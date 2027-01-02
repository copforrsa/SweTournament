const { createClient } = window.supabase;
const noStoreFetch=(input,init={})=>fetch(input,{...init,cache:'no-store'});
const sb=createClient('https://fbppesfxkvledwjemwsn.supabase.co','sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp',{
  global:{fetch:noStoreFetch},
  auth:{
    ...(new URLSearchParams(location.search).has('test_tournament')?{storageKey:'swe-forssadmin-auth-v1'}:{}),
    flowType:'pkce',
    persistSession:true,
    autoRefreshToken:true,
    detectSessionInUrl:true
  }
});

// V41 security foundation: never leak bearer links through Referrer and clear sensitive
// checkout/payment-desk parameters from browser history as soon as they are captured.
const SECURITY_VERSION='41.00';
function sanitizeSensitiveUrlParams(){
  try{
    const u=new URL(location.href);
    const sensitive=['coorg_session_id'];
    let changed=false;
    sensitive.forEach(k=>{if(u.searchParams.has(k)){u.searchParams.delete(k);changed=true;}});
    if(changed) history.replaceState({},'',u.toString());
  }catch(_){}
}
window.addEventListener('pageshow',()=>sanitizeSensitiveUrlParams());

// A nonfatal script or resource error must not produce a global "app failed to load"
// banner across every view. Keep diagnostics for debugging instead.
window.addEventListener('error', (e) => {
  console.error('[SWÉ] Erreur JavaScript ou ressource', e.error || e.message || e);
});

const S={session:null,adminProfile:null,isSuperAdmin:false,superWorkspaces:[],workspace:null,members:[],coorgs:[],coorgCount:0,workspaceFeatures:{max_coorganizers:3,max_coorganizers_cap:100,rankings_enabled:true,league_enabled:true,tournaments_enabled:true,third_half_enabled:false,player_ratings_enabled:false,max_players_cap:35,payments_enabled:true,top_player_enabled:false,match_ratings_enabled:false,team_review_enabled:false},commercialAccess:{subscription_plan:'free',special_access_enabled:false,upgrade_requested_at:null},billingStatus:null,coorgPurchaseConfirming:false,myPermissions:{can_invite_coorganizers:false,can_enter_scores:false,can_add_members:false,can_delete_members:false,can_create_tournaments:false,can_view_players:true,can_generate_teams:false,temporary_admin_until:null},myRatings:[],lastCreatedInvite:null,invites:[],players:[],playerAliases:{},playerParticipations:null,contacts:[],skillReviews:[],skillAggregates:[],teamCodes:[],seasons:[],leagues:[],leaguePlayers:[],activeLeague:null,tournaments:[],activeTour:null,tPlayers:[],teams:[],teamPlayers:[],matchAssignments:[],matches:[],goals:[],teamBalanceScores:[],rankMode:'season',rankingSeasonId:null,rankingSeasonWorkspace:null,channel:null,goalTeamSelections:{},sportsComplexes:[],sportsPitches:[],publicMode:false,publicToken:null,tournamentCreateOpen:false,seasonAdminOpen:false,editingTournamentId:null,teamCompetitionId:null,lastView:null,coorgQuotaRequest:null,superCoorgQuotaRequests:[],myLinkedPlayerId:null,playerDashboard:null,playerDirectory:[],organizerSettings:null,playerRequests:[],identityLinkRequests:[],platformSettings:{consent_gate_enabled:false},thirdHalfFunds:[],thirdHalfPackages:[],thirdHalfAssignments:[],teamReviewState:null,onboardingStatus:null,memberships:[],organizerAccess:null,playerAccountAccess:false,superPlayerAccountAccess:[]};

function workspaceTournamentPlayerCap(format=$('#tourFormat')?.value){
  const raw=Number(S.workspaceFeatures?.max_players_cap);
  // La capacité provient toujours des droits Supabase de l'espace connecté.
  const base=Math.max(10,Math.min(35,Number.isFinite(raw)?Math.floor(raw):10));
  return format==='swe_crown'&&base>=35?36:base;
}
function syncTournamentPlayerCapControl(){
  const input=$('#tourMaxPlayers'),hint=$('#tourMaxPlayersLimit');
  if(!input)return;
  const cap=workspaceTournamentPlayerCap();
  input.max=String(cap);
  if(!input.value||Number(input.value)>cap)input.value=String(cap);
  if(hint)hint.textContent='Limite de joueurs autorisée pour cet espace : '+cap;
}

let safeSyncTimer=null;
let safeSyncBusy=false;
let managerRefreshAt=0,managerReads=0;
const sameWorkspace=(w,user)=>S.workspace?.id===w&&S.session?.user?.id===user;
let lastUserInteractionAt=0;
function markUserInteraction(){lastUserInteractionAt=Date.now();}
['input','change','keydown','pointerdown','touchstart'].forEach(evt=>document.addEventListener(evt,e=>{
  if(e.target?.closest?.('#main')) markUserInteraction();
},{capture:true,passive:true}));
function userIsEditing(){
  const a=document.activeElement;
  if(a&&a.closest?.('#main')&&(/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)||a.isContentEditable))return true;
  return Date.now()-lastUserInteractionAt<30000;
}
function publishPublicAttendance(token,data){
  if(window.swePageViewContext?.token!==token)return;
  window.swePublicAttendance={token,players:data.players||[],registrations:data.tournament_players||[]};
  document.dispatchEvent(new Event('swe:public-attendance'));
}
async function safeAppSync(force=false){
  if(!navigator.onLine||managerReads||!S.spacesReady||S.publicMode||document.querySelector('#view-matches.active'))return;
  // Live changes are delivered separately. Check more often if realtime disconnects.
  const disconnected=['errored','closed'].includes(S.channel?.state);
  const minAge=disconnected?60000:300000;
  if(!force&&Date.now()-managerRefreshAt<minAge)return;
  // Ne jamais reconstruire l'interface pendant une saisie terrain.
  if(safeSyncBusy || userIsEditing() || S.editingTournamentId || S.publicMode || !S.session || !S.workspace || document.visibilityState==='hidden' || document.querySelector('#view-permissions.active,#view-players.active')) return;
  safeSyncBusy=true;
  try{ await loadAll(); }
  catch(e){ console.warn('safeAppSync',e); }
  finally{ safeSyncBusy=false; }
}
function startSafeAppSync(){
  if(safeSyncTimer) clearInterval(safeSyncTimer);
  // Rafraîchissement de sécurité moins agressif : le temps réel reste prioritaire.
  safeSyncTimer=setInterval(safeAppSync,60000);
}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&!userIsEditing()) setTimeout(safeAppSync,800);
});
window.addEventListener('pageshow',e=>{if(e.persisted&&!userIsEditing())setTimeout(()=>safeAppSync(true),800)});
window.addEventListener('online',()=>safeAppSync(true));

const $=s=>document.querySelector(s);
const toast=t=>{const x=$('#toast');x.textContent=t;x.style.display='block';setTimeout(()=>x.style.display='none',2600)};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* Match outcomes are only shown once a result has been confirmed. */
function historyMatchOutcome116(match,side){
  if(!match||!(match.status==='finished'||match.finished_at)||!['home','away'].includes(side))return {kind:'pending',label:''};
  if(match.home_score==null||match.away_score==null||match.home_score===''||match.away_score==='')return {kind:'pending',label:''};
  const home=Number(match.home_score),away=Number(match.away_score);
  if(!Number.isFinite(home)||!Number.isFinite(away)||home<0||away<0)return {kind:'pending',label:''};
  if(home===away){
    const winner=String(match.tie_break_winner_team_id||'');
    const homeId=String(match.home_team_id||''),awayId=String(match.away_team_id||'');
    if(winner&&homeId&&awayId&&homeId!==awayId&&(winner===homeId||winner===awayId)){
      return winner===(side==='home'?homeId:awayId)?{kind:'win',label:'Victoire au départage'}:{kind:'loss',label:'Défaite au départage'};
    }
    return {kind:'draw',label:'Match nul'};
  }
  return (side==='home'?home>away:away>home)?{kind:'win',label:'Victoire'}:{kind:'loss',label:'Défaite'};
}
function historyTeamName116(match,side,name){
  const result=historyMatchOutcome116(match,side);
  return '<b class="history-team-name history-team-name--'+result.kind+'" data-match-outcome="'+result.kind+'">'+esc(name||'?')+(result.label?'<small class="history-team-outcome">'+esc(result.label)+'</small>':'')+'</b>';
}

function setStableHtml(el,html){if(el&&el.innerHTML!==html)el.innerHTML=html;}
const SWE_SIGNATURE_BALLONS=['ballon-feu.webp','ballon-glace.webp','ballon-electricite.webp'];
function defaultPlayerBalloonAvatar(pl){
  const seed=String(pl?.id||pl?.public_player_id||pl?.user_id||pl?.name||'swe');
  let sum=0;for(let i=0;i<seed.length;i++)sum=(sum+seed.charCodeAt(i))%SWE_SIGNATURE_BALLONS.length;
  return './assets/avatars-v4405/'+SWE_SIGNATURE_BALLONS[sum];
}
function playerAvatarHtml(pl,size='sm'){
  const src=String(pl?.avatar_url||defaultPlayerBalloonAvatar(pl)).trim();
  return '<img class="swe-player-avatar swe-player-avatar-'+size+'" src="'+esc(src)+'" alt="Avatar de '+esc(pl?.name||'joueur')+'" loading="lazy" decoding="async">';
}
function rosterPhoto39(pl){
 const img=playerAvatarHtml(pl);
 return pl?.avatar_url?'<button type="button" class="rosterPhoto39" aria-label="Agrandir la photo de '+esc(pl.name)+'">'+img+'</button>':img;
}
function rosterTag39(n){
 const [style,title]=n===0?['first','Nouveau']:n<3?['new',n+' participation'+(n===1?'':'s')]:['regular','Habitué'];
 return '<span class="rosterTag39 '+style+'">'+title+'</span>';
}
// Les seuils utilisent la fraction exacte, et non un pourcentage arrondi.
// La fidélité et le retour sont indépendants : 1-2 participations ne signifient jamais un retour.
function attendanceLevel87(story){
 const n=Number(story?.n)||0,total=Number(story?.recent_total)||0,played=Number(story?.recent_played)||0;
 if(!n)return ['first','Nouveau'];
 if(n<3)return ['new',n+' participation'+(n===1?'':'s')];
 if(total<=0)return story?.sporadic?['occasional87','Occasionnel']:['habitual87','Habitué'];
 if(n>=10&&100*played>=80*total)return ['pillar87','Pilier du groupe'];
 if(n>=5&&100*played>=70*total)return ['regular87','Régulier'];
 if(100*played>=40*total)return ['habitual87','Habitué'];
 return ['occasional87','Occasionnel'];
}
function attendanceReturnDays113(story,referenceDate){
 const last=story?.last_played||story?.last;
 if(!last||!/^\d{4}-\d{2}-\d{2}$/.test(last)||!/^\d{4}-\d{2}-\d{2}$/.test(String(referenceDate||'')))return 0;
 const gap=(Date.parse(referenceDate+'T00:00:00Z')-Date.parse(last+'T00:00:00Z'))/86400000;
 return Number.isFinite(gap)?Math.max(0,Math.floor(gap)):0;
}
function attendanceTag87(story){
 const [style,title]=attendanceLevel87(story);
 const total=Number(story?.recent_total)||0,played=Number(story?.recent_played)||0;
 const detail=[title,total>0?'Présence : '+played+' SWÉ sur '+total+' SWÉ terminés':'Aucune présence historique enregistrée',(Number(story?.n)||0)+' participation'+(Number(story?.n)===1?'':'s')+' au total',story?.games!=null?Number(story.games||0)+' match'+(Number(story.games)===1?'':'s')+' disputé'+(Number(story.games)===1?'':'s'):''].filter(Boolean).join(' · ');
 return '<span class="rosterTag39 '+style+' swe-attendance103" tabindex="0" title="'+esc(detail)+'" aria-label="'+esc(detail)+'" data-attendance-info103="'+esc(detail)+'">'+title+'</span>';
}
// Une inscription ne devient une présence historique qu'après la clôture du SWÉ.
function isPlannedParticipation88(t,r){
 return !!(t&&t.status!=='finished'&&t.status!=='cancelled'&&r?.present&&!r.is_substitute&&(r.registration_status||'confirmed')==='confirmed');
}
function plannedParticipation88(story,planned){
 if(!planned)return '';
 const next=Math.max(0,Math.floor(Number(story?.n)||0))+1;
 return '<span class="plannedParticipation88">'+next+(next===1?'ʳᵉ':'ᵉ')+' participation prévue</span>';
}
function attendanceSummary88(story,planned){
 return attendanceTag87(story)+plannedParticipation88(story,planned);
}
const rosterCache39=new Map();
function adminTag39(pl,tid,planned=false){
 if(!pl||!tid)return '';
 const revision=(S.tournaments||[]).filter(t=>t.status==='finished').map(t=>t.id).sort().join(',');
 let cached=rosterCache39.get(tid);
 if(cached?.revision===revision&&Date.now()-cached.at<120000&&cached.data)return attendanceSummary88(cached.data[pl.id]||{n:0},planned);
 if(!cached||cached.revision!==revision||Date.now()-cached.at>=120000){
  const pending={revision,at:Date.now(),data:null};
  rosterCache39.set(tid,pending);
  Promise.resolve(sb.rpc('swe_roster_attendance87',{p_tournament:tid})).then(({data,error})=>{
   if(rosterCache39.get(tid)!==pending)return;
   if(error||!data){rosterCache39.delete(tid);return}
   pending.data=data;
   document.querySelectorAll('[data-roster-tid]').forEach(node=>{
    if(node.dataset.rosterTid===String(tid))node.outerHTML=attendanceSummary88(data[node.dataset.pid]||{n:0},node.dataset.planned==='1');
   });
  }).catch(()=>{if(rosterCache39.get(tid)===pending)rosterCache39.delete(tid)});
 }
 return '<span data-roster-tid="'+esc(tid)+'" data-pid="'+esc(pl.id)+'" data-planned="'+(planned?'1':'0')+'"></span>';
}
function rosterDialog39(title,body,photo=false){
 const dialog=document.createElement('dialog');dialog.className=photo?'roster39 zoom39':'roster39';
 dialog.setAttribute('aria-label',title);
 dialog.innerHTML='<header><b>'+esc(title)+'</b><button type="button" aria-label="Fermer">×</button></header>'+body;
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();
 dialog.querySelector('header button').onclick=()=>dialog.close();
 dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
 dialog.showModal();return dialog;
}
document.addEventListener('click',e=>{
 const button=e.target.closest('.rosterPhoto39');if(!button)return;
 e.preventDefault();e.stopPropagation();
 const img=button.querySelector('img');
 const dlg=rosterDialog39(img.alt.replace(/^Avatar de /,''),'<div></div>',true);
 const large=new Image();large.alt=img.alt;large.src=img.currentSrc||img.src;dlg.lastChild.append(large);
},true);
let previewTried39=false;
async function previewRoster39(){
 if(previewTried39||!isAdmin()||!S.players.length||new URLSearchParams(location.search).get('testRoster')!=='22')return;
 previewTried39=true;
 const id=S.workspace.id;
 const {data,error}=await sb.rpc('swe_roster_preview_v1',{p_workspace:id});
 if(S.workspace?.id!==id||!isAdmin())return;
 if(error||!data){previewTried39=false;return toast('Aperçu indisponible dans ce groupe.')}
 const {data:attendance}=await sb.rpc('swe_roster42',{p_tournament:null,p_token:id,p_show:null});
 if(S.workspace?.id!==id||!isAdmin())return;
 const rows=data.entrants.map(({id,n},i)=>{
  const pl=S.players.find(p=>p.id===id);
  return '<div class="player row rosterRow39"><b>'+(i+1)+'</b>'+rosterPhoto39(pl)+'<div><strong>'+esc(pl?.name||'Profil indisponible')+'</strong>'+attendanceTag87(attendance?.rows?.[id]||{n})+'</div><small>Confirmé</small></div>';
 });
 const dialog=rosterDialog39(data.title,'<section><p>Aperçu privé · Aucune inscription réelle</p><p>Touche une photo pour l’agrandir.</p>'+rows.join('')+'</section>');
 dialog.addEventListener('close',()=>{const u=new URL(location.href);u.searchParams.delete('testRoster');history.replaceState(history.state,'',u)});
}
function renderPlatformFooter(){
  const footer=$('#platformFooter');
  if(!footer)return;
  const cfg=S.platformSettings||{};
  const enabled=cfg.footer_enabled!==false;
  footer.classList.toggle('hidden',!enabled);
  if(!enabled)return;

  const company=$('#platformFooterCompany');
  const text=$('#platformFooterText');
  const links=$('#platformFooterLinks');
  if(company)company.textContent=cfg.footer_company_name||'SWÉ Tournament';
  if(text)text.textContent=cfg.footer_legal_text||'';
  if(links){
    links.classList.add('platform-footer-links');
    const items=[];
    if(cfg.footer_contact_email)items.push('<a href=\"mailto:'+esc(cfg.footer_contact_email)+'\">Contact</a>');
    if(cfg.footer_legal_url)items.push('<a href=\"'+esc(cfg.footer_legal_url)+'\" target=\"_blank\" rel=\"noopener noreferrer\">Mentions légales</a>');
    if(cfg.footer_privacy_url)items.push('<a href=\"'+esc(cfg.footer_privacy_url)+'\" target=\"_blank\" rel=\"noopener noreferrer\">Confidentialité</a>');
    if(cfg.footer_terms_url)items.push('<a href=\"'+esc(cfg.footer_terms_url)+'\" target=\"_blank\" rel=\"noopener noreferrer\">CGU / CGV</a>');
    links.innerHTML=items.join('');
  }
}
const today=()=>new Date().toISOString().slice(0,10); $('#tourDate').value=today();
function defaultRegistrationDeadlineLocal(dateStr){
  if(!dateStr)return '';
  const d=new Date(dateStr+'T12:00:00-04:00');
  d.setDate(d.getDate()-1);
  const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');
  return y+'-'+m+'-'+day+'T17:00';
}
function registrationDeadlineIso(localValue){
  if(!localValue)return null;
  const d=new Date(localValue+':00-04:00');
  return Number.isFinite(d.getTime())?d.toISOString():null;
}
function syncRegistrationDeadline(dateSelector,deadlineSelector){
  const dateEl=$(dateSelector),deadlineEl=$(deadlineSelector);
  if(!dateEl||!deadlineEl)return;
  const apply=()=>{deadlineEl.value=defaultRegistrationDeadlineLocal(dateEl.value)};
  dateEl.addEventListener('change',apply);
  if(dateEl.value&&!deadlineEl.value)apply();
}
syncRegistrationDeadline('#tourDate','#tourRegistrationDeadline');
syncRegistrationDeadline('#leagueSessionDate','#leagueSessionRegistrationDeadline');

const DEFAULT_VENUE_META={
  'mada football club':{city:'Ducos',type:'Outdoor',hours:'Lun 16h-23h ; Mar 15h-23h ; Mer 14h-23h ; Jeu-Ven 15h-23h ; Sam 14h-23h ; Dim 15h-20h'},
  'arena martinique / arena play on':{city:'Schœlcher',type:'Indoor',hours:'Environ 9h-22h30, 7j/7'}
};
function venueMeta(c){return DEFAULT_VENUE_META[String(c?.name||'').trim().toLowerCase()]||null}
async function ensureDefaultSportsVenues(){
  if(!S.isSuperAdmin)return;
  // Les complexes sont désormais administrés par le Super Admin.
  // On ne crée les lieux de démonstration que sur une installation totalement vide,
  // afin qu'un complexe supprimé volontairement ne soit jamais recréé au prochain chargement.
  if((S.sportsComplexes||[]).length)return;
  const wanted=[{name:'Mada football club',city:'Ducos',pitches:['Terrain 1','Terrain 2','Terrain 3']},{name:'Arena Martinique / Arena Play On',city:'Schœlcher',pitches:['Terrain 1','Terrain 2','Terrain 3','Terrain 4']}];
  let changed=false;
  for(const v of wanted){let c=(S.sportsComplexes||[]).find(x=>String(x.name||'').trim().toLowerCase()===v.name.toLowerCase());if(!c){const created=await sb.rpc('super_admin_manage_sports_complex',{p_action:'create',p_name:v.name,p_city:v.city,p_active:true});if(created.error){console.warn('seed complex',v.name,created.error);continue}changed=true;const rr=await sb.rpc('get_sports_venues');if(!rr.error){S.sportsComplexes=Array.isArray(rr.data?.complexes)?rr.data.complexes:[];S.sportsPitches=Array.isArray(rr.data?.pitches)?rr.data.pitches:[];}c=(S.sportsComplexes||[]).find(x=>String(x.name||'').trim().toLowerCase()===v.name.toLowerCase());}if(!c)continue;const current=(S.sportsPitches||[]).filter(p=>String(p.complex_id)===String(c.id));for(const pitch of v.pitches){if(!current.some(p=>String(p.name||'').trim().toLowerCase()===pitch.toLowerCase())){const rr=await sb.rpc('super_admin_manage_sports_pitch',{p_action:'create',p_complex_id:c.id,p_name:pitch,p_active:true});if(!rr.error)changed=true;}}}
  if(changed){const rr=await sb.rpc('get_sports_venues');if(!rr.error){S.sportsComplexes=Array.isArray(rr.data?.complexes)?rr.data.complexes:[];S.sportsPitches=Array.isArray(rr.data?.pitches)?rr.data.pitches:[];renderVenueSelectors();renderSuperAdminVenues();}}
}

async function loadSportsVenues(autoSeed=true){
  const {data,error}=await sb.rpc('get_sports_venues');
  if(error){console.warn('sports venues',error);return}
  S.sportsComplexes=Array.isArray(data?.complexes)?data.complexes:[];
  S.sportsPitches=Array.isArray(data?.pitches)?data.pitches:[];
  renderVenueSelectors();
  if(S.isSuperAdmin)renderSuperAdminVenues();
  if(autoSeed&&S.isSuperAdmin)await ensureDefaultSportsVenues();
}
function complexLabel(id){
  const c=S.sportsComplexes.find(x=>x.id===id);return c?([c.name,c.city].filter(Boolean).join(' • ')):'Complexe';
}
function pitchName(id){return S.sportsPitches.find(x=>x.id===id)?.name||'Terrain'}
function renderVenueSelectors(){
  const activeComplexes=S.sportsComplexes.filter(x=>x.active!==false);
  const options='<option value="">Choisir le complexe</option>'+activeComplexes.map(c=>'<option value="'+c.id+'">'+esc(complexLabel(c.id))+'</option>').join('');
  if($('#tourComplex')){$('#tourComplex').innerHTML=options;renderTournamentPitchChoices();}
  if($('#leagueSessionComplex')){$('#leagueSessionComplex').innerHTML=options;renderLeaguePitchSelect();}
  renderMatchPitchSelect();
}
function renderTournamentPitchChoices(){
  const box=$('#tourPitchChoices');if(!box)return;
  const cid=$('#tourComplex')?.value||'';
  const pitches=S.sportsPitches.filter(x=>x.active!==false&&x.complex_id===cid);
  box.innerHTML=pitches.length
    ? '<div class="muted" style="margin-bottom:6px">Terrains réservés (maximum 3)</div>'+pitches.map(p=>'<label class="player row" style="justify-content:flex-start;margin:5px 0"><input class="tourPitchCheck" type="checkbox" value="'+p.id+'" style="width:auto"><span><b>'+esc(p.name)+'</b></span></label>').join('')
    : '<div class="muted">Choisis d’abord un complexe disposant de terrains actifs.</div>';
  box.querySelectorAll('.tourPitchCheck').forEach(ch=>ch.onchange=()=>{
    const checked=[...box.querySelectorAll('.tourPitchCheck:checked')];
    if(checked.length>3){ch.checked=false;toast('Maximum 3 terrains pour un tournoi.');}
  });
}
function renderLeaguePitchSelect(){
  const sel=$('#leagueSessionPitch');if(!sel)return;
  const cid=$('#leagueSessionComplex')?.value||'';
  const pitches=S.sportsPitches.filter(x=>x.active!==false&&x.complex_id===cid);
  sel.innerHTML='<option value="">Choisir le terrain</option>'+pitches.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('');
}
function renderMatchPitchSelect(){
  const sel=$('#pitch');if(!sel)return;
  const t=currentTour();
  let pitches=[];
  if(t?.reserved_pitch_ids?.length)pitches=S.sportsPitches.filter(p=>t.reserved_pitch_ids.includes(p.id));
  if(!pitches.length)pitches=S.sportsPitches.filter(p=>p.active!==false);
  sel.innerHTML='<option value="">Terrain</option>'+pitches.map(p=>'<option value="'+esc(p.name)+'">'+esc(p.name)+' • '+esc(complexLabel(p.complex_id))+'</option>').join('');
}

function hostFirstName(){
  const u=S.session?.user;
  if(isAdmin()&&S.adminProfile?.first_name){
    return String(S.adminProfile.first_name).trim().split(/\s+/)[0];
  }
  const md=u?.user_metadata||{};
  const raw=(md.first_name||md.given_name||md.name||md.full_name||'').trim();
  if(raw)return raw.split(/\s+/)[0];
  // Ne jamais fabriquer le prénom depuis l'adresse e-mail (ex. la.louison -> La).
  // Si aucun prénom de profil n'est disponible, utiliser un accueil neutre.
  return 'à toi';
}
function renderHostWelcome(){
  const title=$('#hostWelcomeTitle'),email=$('#hostWelcomeEmail'),rights=$('#coorgMyRights');
  if(title)title.textContent='👋 Bonjour '+hostFirstName()+' !';
  if(email)email.textContent='Connecté avec : '+(S.session?.user?.email||'email indisponible');
  if(!rights)return;
  if(!isCoorg()){
    rights.classList.add('hidden');
    rights.innerHTML='';
    return;
  }
  rights.classList.remove('hidden');
  const defs=[
    ['can_enter_scores','⚽ Saisir les scores pendant les matchs'],
    ['can_generate_teams','👥 Générer les équipes'],
    ['can_create_tournaments','📅 Créer des tournois'],
    ['can_view_players','👤 Voir les joueurs'],
    ['can_add_members','➕ Ajouter des membres'],
    ['can_delete_members','🗑️ Supprimer des membres'],
    ['can_invite_coorganizers','🔗 Inviter des co-organisateurs']
  ];
  const granted=defs.filter(([key])=>!!S.myPermissions?.[key]);
  const temp=hasTemporaryAdmin();
  rights.innerHTML=
    '<div class="player" style="background:#f8fbf9">'+
      '<div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">'+
        '<div><b>🔐 Mes autorisations</b><div class="muted" style="margin-top:3px">Droits accordés par l’administrateur</div></div>'+
        '<span class="guest-badge">'+(temp?'Admin temporaire':'Co-gestionnaire')+'</span>'+
      '</div>'+
      '<div style="margin-top:10px">'+
        (granted.length?granted.map(([,label])=>'<span class="guest-badge" style="margin:3px 5px 3px 0;background:#e7f6ec;color:#126b34">'+label+'</span>').join(''):'<span class="muted">Aucune autorisation particulière.</span>')+
      '</div>'+
      (S.myPermissions?.can_enter_scores?'<div class="muted" style="margin-top:9px">✅ Tu peux saisir et modifier les scores pendant les matchs en cours.</div>':'')+
    '</div>';
}

function sweWrappedAuthForm(){
  const wi=sweWrappedIntent(),card=document.getElementById('loginCard');if(!wi||!card)return;
  if(document.getElementById('sweWrappedLoginNotice'))return;
  const n=document.createElement('div');n.id='sweWrappedLoginNotice';n.style.cssText='padding:15px;margin-bottom:16px;border-radius:12px;background:#102f49;color:white';
  const title=document.createElement('strong');title.textContent='🏆 SWÉ Wrapped 2026';const name=document.createElement('h3');name.style.color='#f5d66a';name.textContent=wi.name||'Profil sélectionné';const msg=document.createElement('p');msg.textContent='Connecte-toi ou crée un compte pour demander le rattachement à ce profil historique.';n.append(title,name,msg);card.prepend(n);
  const signup=document.getElementById('signup'),login=document.getElementById('login'),password=document.getElementById('password');if(!signup||!login||!password)return;
  const fields=document.createElement('div');fields.hidden=true;fields.style.margin='10px 0';const label=document.createElement('label');label.textContent='Confirmer le mot de passe';const confirm=document.createElement('input');confirm.type='password';confirm.autocomplete='new-password';confirm.placeholder='Confirmer le mot de passe';fields.append(label,confirm);password.after(fields);
  let creating=false;
  signup.addEventListener('click',ev=>{if(!creating){ev.preventDefault();ev.stopImmediatePropagation();creating=true;fields.hidden=false;signup.textContent='Valider mon inscription';login.textContent='Déjà un compte ?';password.autocomplete='new-password';msg.textContent='Création du compte pour le profil '+wi.name+'. Le rattachement devra être vérifié.';return;}if(password.value.length<6||password.value!==confirm.value){ev.preventDefault();ev.stopImmediatePropagation();msg.textContent='Choisis un mot de passe de 6 caractères minimum et confirme-le à l’identique.';return;}},true);
  login.addEventListener('click',ev=>{if(!creating)return;ev.preventDefault();ev.stopImmediatePropagation();creating=false;fields.hidden=true;signup.textContent='Créer mon compte';login.textContent='Se connecter';password.autocomplete='current-password';msg.textContent='Connecte-toi pour retrouver ton profil historique.';},true);
}
function sweWrappedIntent(){
  const q=new URLSearchParams(location.search),id=q.get('wrappedPlayer');
  if(id&&/^[0-9a-f-]{36}$/i.test(id)){const intent={id,name:q.get('wrappedName')||'',code:q.get('wrappedCode')||''};try{localStorage.setItem('swe_wrapped_intent',JSON.stringify(intent));}catch(_){}return intent;}
  try{return JSON.parse(localStorage.getItem('swe_wrapped_intent')||'null');}catch(_){return null;}
}
function sweWrappedResume(){
  const intent=sweWrappedIntent();if(!intent||!S.session||S.publicMode)return;
  if(isAdmin()&&S.workspace){sweWrappedPreviewButton();const b=document.getElementById('sweWrappedPreviewButton');if(b&&!document.getElementById('sweWrappedPreviewDialog')?.open){b.click();}return;}
  const host=document.querySelector('#view-myplayer');if(!host)return;
  let box=document.getElementById('sweWrappedPending');if(!box){box=document.createElement('div');box.id='sweWrappedPending';box.className='card';host.prepend(box);}
  box.replaceChildren();const h=document.createElement('h2');h.textContent='🏆 Bilan 2026 — '+intent.name;const p=document.createElement('p');p.textContent='Associe ton compte à ton profil historique. Le bilan sera accessible après publication et vérification du rattachement.';box.append(h,p);
  if(intent.code){const b=document.createElement('button');b.textContent='Retrouver mon profil historique';b.onclick=()=>{const input=document.getElementById('mySweHistoryCode');if(input){input.value=intent.code;document.getElementById('mySweHistorySearch')?.click();}};box.append(b);}
}
function mountSuperAdminWrappedAnalytics(){
 const host=document.getElementById('superAdminPanel');if(!host||!S.isSuperAdmin)return;
 host.querySelector('#saWrappedAnalytics')?.remove();
 const card=document.createElement('details');card.id='saWrappedAnalytics';card.className='card';card.style.cssText='padding:18px;margin:16px 0;background:#142a3b;color:#e5f4ed;border:1px solid #34546a;border-radius:14px';card.open=true;
 const title=document.createElement('summary');title.textContent='👁️ SWÉ Wrapped — Suivi des consultations';title.style.cssText='font-size:1.05rem;font-weight:800;cursor:pointer;color:#facc15';card.append(title);
 const metrics=document.createElement('div');metrics.style.cssText='display:flex;flex-wrap:wrap;gap:12px;margin:16px 0';card.append(metrics);
 const info=document.createElement('p');info.style.color='#cbd5e1';card.append(info);
 const list=document.createElement('details');const listTitle=document.createElement('summary');listTitle.textContent='Joueurs identifiés et dernières visites';listTitle.style.fontWeight='700';list.append(listTitle);const rows=document.createElement('div');list.append(rows);card.append(list);
 const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Actualiser les consultations';refresh.style.cssText='margin-top:14px;max-width:320px;width:100%';card.append(refresh);
 const load=async()=>{refresh.disabled=true;info.textContent='Chargement…';
 try{
 const [counts,report]=await Promise.all([sb.rpc('swe_wrapped_visit_counts'),sb.rpc('admin_swe_wrapped_visitor_report')]);
 if(counts.error||report.error)throw counts.error||report.error;
 const v=counts.data||{},d=report.data||{};metrics.replaceChildren();
 for(const [label,value] of [['Total des vues',v.total_views],['Bilan collectif',v.group_views],['Bilans individuels',v.individual_views]]){
 const tile=document.createElement('div');tile.style.cssText='flex:1;min-width:120px;padding:12px;background:#20384c;border-radius:10px';const l=document.createElement('small');l.textContent=label;l.style.color='#cbd5e1';const n=document.createElement('strong');n.textContent=Number(value||0).toLocaleString('fr-FR');n.style.cssText='display:block;color:#facc15;font-size:1.65rem';tile.append(l,n);metrics.append(tile);}
 info.textContent=Number(d.identified_players||0)+' joueur(s) identifié(s) · '+Number(d.unlinked_accounts||0)+' compte(s) non rattaché(s) · '+Number(d.unidentified_views||0)+' consultation(s) sans identité enregistrée.';
 rows.replaceChildren();
 for(const x of d.named_visitors||[]){const row=document.createElement('div');row.style.cssText='padding:12px 0;border-bottom:1px solid #475569';const name=document.createElement('b');name.textContent=x.name;const detail=document.createElement('p');detail.style.cssText='margin:5px 0;color:#cbd5e1;font-size:.85rem';detail.textContent=x.views+' consultation(s) · Groupe : '+x.group_views+' · Individuelles : '+x.individual_views+' · Dernière visite : '+new Date(x.last_visit).toLocaleString('fr-FR',{timeZone:'America/Martinique',dateStyle:'short',timeStyle:'short'});row.append(name,detail);rows.append(row);}
 if(!(d.named_visitors||[]).length)rows.textContent='Aucun joueur identifié pour le moment.';
 }catch(error){metrics.replaceChildren();rows.replaceChildren();info.textContent='Suivi indisponible : '+(error.message||'erreur de chargement');}finally{refresh.disabled=false;}
 };
 refresh.onclick=load;const anchor=host.querySelector('#saSummaryCards');if(anchor)anchor.after(card);else host.prepend(card);void load();
}
function sweWrappedPreviewButton(){
  const host=document.querySelector('#view-home');
  if(!host)return;
  let button=document.getElementById('sweWrappedPreviewButton');
  if(!isAdmin()||!S.workspace||S.publicMode){button?.remove();return;}
  if(button)return;
  button=document.createElement('button');button.id='sweWrappedPreviewButton';button.type='button';button.textContent='🏆 SWÉ Wrapped 2026 — aperçu admin';button.style.cssText='display:block;margin:12px 0;padding:14px;background:#172033;color:#facc15;font-weight:800;border-radius:12px';
  button.onclick=async()=>{
    const old=document.getElementById('sweWrappedPreviewDialog');old?.remove();
    const dialog=document.createElement('dialog');dialog.id='sweWrappedPreviewDialog';dialog.style.cssText='width:min(94vw,620px);max-height:85vh;overflow:auto;background:#111827;color:white;border:1px solid #d4af37;border-radius:18px;padding:20px';
    const close=document.createElement('button');close.textContent='Fermer';close.onclick=()=>dialog.close();dialog.append(close);
    const title=document.createElement('h2');title.textContent='SWÉ WRAPPED 2026';dialog.append(title);
    const note=document.createElement('p');note.textContent='Aperçu administrateur · données provisoires · matchs affectés';dialog.append(note);
    document.body.append(dialog);dialog.showModal();
    const result=await sb.from('swe_wrapped_preview').select('player_id,payload').eq('workspace_id',S.workspace.id).eq('season_id','90968c8a-4d66-40d3-9b42-386ce96b54e0');
    if(result.error){note.textContent='Accès indisponible : '+result.error.message;return;}
    const mvpResult=await sb.rpc('swe_wrapped_mvp_rankings');
    const mvpCounts=new Map((mvpResult.data?.players||[]).map(p=>[p.player_id,p.mvp_count]));
    const rows=(result.data||[]).map(row=>({...row,payload:{...row.payload,mvp_count:mvpResult.error?'—':(mvpCounts.get(row.player_id)||0)}})).sort((a,b)=>a.payload.name.localeCompare(b.payload.name,'fr'));
    const select=document.createElement('select');select.style.cssText='width:100%;padding:10px;color:#111827;background:white';dialog.append(select);
    for(const row of rows){const option=document.createElement('option');option.value=row.player_id;option.textContent=row.payload.name;select.append(option);}
    const privacy=document.createElement('section');privacy.style.cssText='padding:14px;background:#1f2937;border-radius:12px;margin:12px 0';dialog.append(privacy);
    let visibilityRows=[];
    const renderVisibility=()=>{
      privacy.replaceChildren();const state=visibilityRows.find(x=>x.id===select.value),row=rows.find(x=>x.player_id===select.value);if(!row)return;
      const title=document.createElement('h3');title.textContent='Accès et confidentialité';privacy.append(title);
      const full=document.createElement('a');full.href='/wrapped-auth.html?'+new URLSearchParams({wrappedPlayer:row.player_id,wrappedName:row.payload.name});full.target='_blank';full.rel='noopener noreferrer';full.textContent='Ouvrir la fiche Wrapped complète';full.style.cssText='display:block;color:#facc15;margin:8px 0;text-decoration:underline';privacy.append(full);
      const status=document.createElement('p');status.textContent=!state?'État de publication indisponible':state.linked?'Profil rattaché ou demande en cours — accès privé':state.detailed?'Bilan sportif public autorisé':state.public?'Aperçu des chiffres collectifs en libre accès':'Aperçu individuel masqué';privacy.append(status);
      if(!state||state.linked)return;
      for(const [value,label] of [['preview','Autoriser l’aperçu'],['public','Autoriser le bilan sportif détaillé'],['hidden','Masquer le profil individuel']]){
        const b=document.createElement('button');b.textContent=label;b.style.cssText='display:block;width:100%;margin:8px 0';b.onclick=async()=>{if(value==='public'&&!confirm('Confirme que le joueur (ou son représentant légal si nécessaire) a autorisé cette publication.'))return;b.disabled=true;const {error}=await sb.rpc('admin_set_swe_wrapped_visibility',{p_player:row.player_id,p_visibility:value});if(error){b.disabled=false;return toast(error.message);}await refreshVisibility();};privacy.append(b);
      }
    };
    async function refreshVisibility(){const {data,error}=await sb.rpc('swe_wrapped_public_profiles');if(error){visibilityRows=[];}else visibilityRows=data||[];renderVisibility();}
    select.addEventListener('change',renderVisibility);refreshVisibility();
    const body=document.createElement('div');dialog.append(body);
    function render(){
      const p=rows.find(r=>r.player_id===select.value)?.payload;body.replaceChildren();if(!p){body.textContent='Aucun bilan disponible';return;}
      const h=p.history||[],t=p.tournament_history||[],fmt=n=>n==null?'—':Number(n).toFixed(1),e=esc;
      const best=[...h].sort((a,b)=>b.rating-a.rating||b.goals-a.goals)[0],worst=[...h].sort((a,b)=>a.rating-b.rating)[0];
      const ranked=[...t].sort((a,b)=>a.place-b.place),attack=[...t].sort((a,b)=>b.gf-a.gf)[0],defense=[...t].sort((a,b)=>a.ga-b.ga)[0];
      const tile=(label,value)=>'<div style="background:#263247;padding:14px;border-radius:12px"><strong style="display:block;color:#facc15;font-size:1.65rem">'+e(String(value??'—'))+'</strong>'+e(label)+'</div>';
      const grid=items=>'<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0">'+items.map(x=>tile(...x)).join('')+'</div>';
      const section=(title,html)=>'<section style="margin:24px 0"><h3 style="color:#facc15;border-bottom:1px solid #475569;padding-bottom:8px">'+e(title)+'</h3>'+html+'</section>';
      const match=m=>m?e(m.tournament)+' · '+e(m.date)+'<br><b>'+m.gf+' – '+m.ga+' · '+fmt(m.rating)+'/10</b><br>'+m.goals+' but(s) · '+m.assists+' passe(s)':'Non disponible';
      const team=x=>x?e(x.team)+' · '+e(x.tournament)+'<br><b>'+x.place+'e / '+x.teams+' · '+x.gf+' BP · '+x.ga+' BC</b><br>'+x.played+' matchs':'Non disponible';
      const points=h.map((m,i)=>[15+i*270/Math.max(1,h.length-1),110-9*m.rating]);
      const chart=h.length?'<svg viewBox="0 0 300 125" style="width:100%;background:#202b3d;border-radius:12px"><path d="M15 20H285 M15 65H285 M15 110H285" stroke="#526078" fill="none"/><polyline points="'+points.map(x=>x.join(',')).join(' ')+'" fill="none" stroke="#facc15" stroke-width="2"/><text x="3" y="20" fill="white" font-size="8">10</text><text x="3" y="65" fill="white" font-size="8">5</text></svg>':'Aucune note disponible';
      body.innerHTML='<div style="text-align:center;padding:24px;background:linear-gradient(145deg,#463615,#111827);border-radius:16px;margin-top:12px"><small>TON SWÉ · TES STATS · TON HISTOIRE</small><h2 style="color:#facc15;font-size:2rem">'+e(p.name)+'</h2><b>SAISON 2026</b></div>'+
      section('⚽ Ta saison en chiffres',grid([['Matchs recensés',p.matches],['Buts',p.goals],['Passes décisives',p.assists],['Victoires',p.wins],['Nuls',p.draws],['Défaites',p.matches-p.wins-p.draws],['Tournois présents',p.participations],['Note moyenne /10',fmt(p.avg_rating)],['MVP de tournoi',p.mvp_count],['Contributions / match',p.matches?fmt((p.goals+p.assists)/p.matches):'—'],['Victoires',p.matches?Math.round(100*p.wins/p.matches)+'%':'—']]))+
      section('📅 Ton histoire',grid([['Premier SWÉ de la saison',p.first_date],['Dernier SWÉ',p.last_date]]))+
      section('⭐ Tes records individuels','<p><b>Meilleur match</b><br>'+match(best)+'</p><p><b>Match le plus difficile</b><br>'+match(worst)+'</p>')+
      section('📈 Évolution des notes',chart+grid([['Première note',fmt(h[0]?.rating)],['Dernière note',fmt(h[h.length-1]?.rating)],['Meilleure note',fmt(best?.rating)],['Note la plus basse',fmt(worst?.rating)]]))+
      section('🏆 Classements et équipes','<small>Classement calculé aux points sur les matchs terminés, hors classement final spécifique aux formats.</small><p><b>Meilleur classement</b><br>'+team(ranked[0])+'</p><p><b>Moins bon classement</b><br>'+team(ranked[ranked.length-1])+'</p><p><b>Équipe la plus offensive</b><br>'+team(attack)+'</p><p><b>Équipe la moins perméable</b><br>'+team(defense)+'</p>')+
      section('📋 Historique des matchs','<details><summary>Afficher les '+h.length+' rencontres</summary>'+h.map(m=>'<p>'+match(m)+'</p>').join('')+'</details>')+
      section('🎖️ Appréciation de ta saison',(()=>{
function sweBuildAssessment(p, rows = []) {
  const num = v => Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0;
  const f = v => Number(v).toLocaleString('fr-FR',{maximumFractionDigits:2});
  const qty = (n,s,plural=s+'s')=>n+' '+(n===1?s:plural);
  const g=num(p.goals), a=num(p.assists), m=num(p.matches), n=num(p.participations), w=num(p.wins), c=g+a;
  const pct=m?Math.round(100*w/m):null;
  const rating=p.avg_rating!=null&&Number.isFinite(Number(p.avg_rating))?Number(p.avg_rating):null;
  const h=Array.isArray(p.history)?p.history.filter(x=>x&&typeof x==='object'):[];
  const rated=h.filter(x=>x.rating!=null&&x.rating!==''&&Number.isFinite(Number(x.rating))&&Number(x.rating)>=0&&Number(x.rating)<=10);
  const impact=x=>num(x.goals)+num(x.assists);
  const diff=x=>Number(x.gf||0)-Number(x.ga||0);
  const order=(x,y)=>impact(y)-impact(x)||diff(y)-diff(x)||String(x.date||'').localeCompare(String(y.date||''))||num(x.match)-num(y.match);
  const bestRated=[...rated].sort((x,y)=>Number(y.rating)-Number(x.rating)||order(x,y))[0];
  const bestAttack=[...h].filter(x=>impact(x)>0).sort(order)[0];
  const reference=bestRated||bestAttack;
  const ranks=rows.filter(x=>x&&num(x.matches)>0);
  const rank=fn=>m>0&&ranks.length?1+ranks.filter(x=>fn(x)>fn(p)).length:null;
  const gr=g>0?rank(x=>num(x.goals)):null, ar=a>0?rank(x=>num(x.assists)):null, cr=c>0?rank(x=>num(x.goals)+num(x.assists)):null, nr=n>0?rank(x=>num(x.participations)):null;
  const rankLabel=x=>x===1?'1er':x+'e';
  const promising=m>=3&&m<10&&rating!=null&&rating>=6.5;
  let title=promising?'Un talent que l’on aimerait voir plus souvent !':m<10?'Un parcours à développer':gr===1?'Le roi des buteurs':ar===1?'Le maître de la dernière passe':cr===1?'Le joueur le plus décisif de la saison':gr&&gr<=3?'Un finisseur sur le podium':ar&&ar<=3?'Un créateur de premier plan':pct>=60?'Un bilan collectif de premier plan':c===0?'Une saison pour construire tes repères':'Une saison pour franchir un cap';
  const strengths=[],progress=[],targets=[];
  const intro=p.name+', '+qty(n,'tournoi')+' et '+qty(m,'match')+' recensés cette saison.'+(rating!=null?' Note moyenne : '+f(rating)+'/10.':'');
  if(promising)strengths.push('Tu as particulièrement bien démarré : '+f(rating)+'/10 de moyenne en seulement '+qty(m,'match')+'. Le groupe gagnerait à profiter plus souvent de tes qualités.');
  if(gr)strengths.push(rankLabel(gr)+' au classement des buteurs avec '+qty(g,'but')+'.');
  if(ar)strengths.push(rankLabel(ar)+' au classement des passeurs avec '+qty(a,'passe décisive','passes décisives')+'.');
  if(cr)strengths.push(rankLabel(cr)+' au classement des contributions offensives : '+c+'.');
  if(!gr&&!ar&&c>0)strengths.push(qty(g,'but')+' et '+qty(a,'passe décisive','passes décisives')+' enregistrés.');
  if(nr&&nr<=5)strengths.push(rankLabel(nr)+' ex æquo possible en nombre de tournois : une présence précieuse pour le groupe.');
  if(m)strengths.push(qty(w,'victoire')+' en '+qty(m,'match')+' ('+pct+' % de victoires collectives).');
  else strengths.push('Pas encore assez de rencontres recensées pour établir un bilan de jeu.');
  const dated=h.filter(x=>x.date);
  if(rated.length>=10){
    const chronological=[...rated].sort((x,y)=>String(x.date||'').localeCompare(String(y.date||''))||num(x.match)-num(y.match));
    const k=Math.ceil(chronological.length/2), mean=list=>list.reduce((v,x)=>v+Number(x.rating),0)/list.length;
    const delta=mean(chronological.slice(k))-mean(chronological.slice(0,k));
    if(delta>=.3)strengths.push('Ta note moyenne a progressé de '+f(delta)+' point entre les deux moitiés des matchs notés.');
    else if(delta<=-.3)progress.push('Retrouver davantage de régularité : ta moyenne a reculé de '+f(-delta)+' point entre les deux moitiés des matchs notés.');
  }
  if(m>=10&&c===0)progress.push('Aucune contribution offensive enregistrée : cherche des occasions de frappe et de dernière passe. Ces chiffres ne mesurent pas ton apport défensif.');
  else if(m>=10&&a<g/3)progress.push('Tes '+qty(a,'passe décisive','passes décisives')+' laissent une vraie marge de progression dans la création pour tes partenaires.');
  else if(m>=10&&g<a/2)progress.push('Cherche davantage de situations de finition sans sacrifier ton jeu collectif.');
  else if(m>=10&&c/m<.6)progress.push('Avec '+f(c/m)+' contribution offensive par match, tu peux davantage peser sur le jeu dans la zone de finition.');
  if(m>=10&&pct<40)progress.push('Les '+pct+' % de victoires collectives laissent de la marge ; ce résultat dépend aussi de tes équipes.');
  const dateLabel=v=>{const parts=String(v||'').match(/^(\d{4})-(\d{2})-(\d{2})/);return parts?parts[3]+'/'+parts[2]+'/'+parts[1]:String(v||'');};
  if(reference){
    const context=[reference.tournament,dateLabel(reference.date),reference.match!=null?'match n°'+reference.match:''].filter(Boolean).join(' · ');
    const score=reference.gf!=null&&reference.ga!=null?((Number(reference.gf)>Number(reference.ga)?'victoire':Number(reference.gf)===Number(reference.ga)?'match nul':'défaite')+' '+reference.gf+'–'+reference.ga):'';
    const performance=[bestRated?f(reference.rating)+'/10':'',qty(num(reference.goals),'but'),qty(num(reference.assists),'passe décisive','passes décisives'),score].filter(Boolean).join(' · ');
    progress.push('Cherche à reproduire ta meilleure performance plus régulièrement. Ton match de référence'+(bestRated?' (meilleure note disponible)':' (meilleure contribution offensive recensée)')+' : '+(context?context+' — ':'')+performance+'.');
  } else progress.push('Construis un premier match de référence : aucune performance individuelle suffisamment documentée ne permet encore de désigner une rencontre.');
  if(m<10){
    if(promising)targets.push('Reviens plus souvent : vise au moins 4 tournois sur la saison 2 et cherche à maintenir cette qualité de jeu.');
    else targets.push('Vise au moins '+Math.max(3,n+2)+' tournois pour progresser et disposer d’un bilan plus représentatif.');
    if(m>0&&c>0)targets.push('Sur ces prochaines rencontres, vise une contribution offensive au moins tous les '+Math.max(1,Math.min(3,Math.floor(m/c)))+' matchs et cherche à améliorer ce rythme.');
  } else {
    const goalTarget=g+Math.max(3,Math.ceil(g*.25),Math.ceil(m/8));
    const assistTarget=a+Math.max(2,Math.ceil(a*.30),Math.ceil(m/10));
    targets.push('Sur un volume comparable de '+m+' matchs, vise '+goalTarget+' buts (+'+(goalTarget-g)+') et '+assistTarget+' passes décisives (+'+(assistTarget-a)+'), soit '+(goalTarget+assistTarget)+' contributions offensives au total.');
    if(pct>=90)targets.push('Maintenir ton taux de victoire collectif exceptionnel, autour de '+pct+' %.');
    else targets.push('Viser '+Math.min(95,pct+10)+' % de victoires collectives, un objectif à construire avec tes coéquipiers.');
    if(rating!=null&&bestRated&&Number(bestRated.rating)>rating+.2&&rated.length>=5){
      const targetRating=Math.min(10,Number(bestRated.rating),Math.round((rating+.5)*10)/10);
      targets.push('Faire progresser ta note moyenne vers '+f(targetRating)+'/10, en t’appuyant sur ton match de référence.');
    }
  }
  return {title,intro,strengths,progress,targets,note:'Objectifs de progression indicatifs, et non prévisions. Les classements sont calculés sur les statistiques disponibles ; les résultats collectifs et les notes ne résument pas le niveau individuel.'};
}
function sweAssessmentHtml(p,rows,e){
  const b=sweBuildAssessment(p,rows);
  return '<h3>'+e(b.title)+'</h3><p>'+e(b.intro)+'</p><h4>💪 Tes points forts et résultats</h4><p>'+b.strengths.map(e).join(' ')+'</p><h4>📈 Tes axes de progression</h4><p>'+b.progress.map(e).join(' ')+'</p><h4>🎯 Tes défis pour la saison 2</h4><p>'+b.targets.map(e).join(' ')+'</p><small>'+e(b.note)+'</small>';
}
return '<div style="background:linear-gradient(145deg,#3b3019,#202b3d);border:1px solid #a98438;padding:18px;border-radius:16px">'+sweAssessmentHtml(p,rows.map(r=>r.payload),e)+'</div>';
      })());
    }
    select.value=rows.find(r=>r.player_id===sweWrappedIntent()?.id)?.player_id||rows.find(r=>r.player_id===S.myLinkedPlayerId)?.player_id||rows.find(r=>r.payload.name==='Forssa')?.player_id||rows[0]?.player_id||'';select.onchange=render;render();
  };host.prepend(button);
}
function setView(v){
  if(window.SWE_SPACES)v=window.SWE_SPACES.beforeView(v);
  sweWrappedPreviewButton();
  const previousView=S.lastView;
  if(v==='myplayer'&&!S.playerAccountAccess&&S.workspace)v='home';
  if(v==='permissions'&&!isAdmin())v='home';
  if(v==='coorganizers'&&!isAdmin())v='home';
  if(v==='players'&&isCoorg()&&!hasTemporaryAdmin()&&!S.myPermissions.can_view_players)v='home';
  if(v==='tournaments'&&!S.workspaceFeatures.tournaments_enabled)v='home';
  if(v==='league'&&!S.workspaceFeatures.league_enabled)v='home';
  if(v==='ranking'&&!S.workspaceFeatures.rankings_enabled)v='home';
  if(v==='matches'&&isCoorg()&&!hasTemporaryAdmin()&&!S.myPermissions.can_enter_scores)v='home';
  document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id==='view-'+v));
  document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x.dataset.view===v));
  const activeTab=document.querySelector('.tab.active');
  if(activeTab&&window.matchMedia('(max-width:650px)').matches){
    // Move only the horizontal tab strip; scrollIntoView also moves the page.
    const strip=activeTab.parentElement;
    if(strip)strip.scrollLeft=Math.max(0,activeTab.offsetLeft-strip.offsetLeft-(strip.clientWidth-activeTab.offsetWidth)/2);
  }
  if(v==='league')renderLeague().catch(e=>console.error('league',e));
  if(v==='tournaments')renderSeasonScorerSummary().catch(e=>console.error('season ranking',e));
  if(v==='teams'){
    if(S.activeTour&&S.tournaments.some(t=>String(t.id)===String(S.activeTour)))S.teamCompetitionId=S.activeTour;
    renderTeams();
    // Relecture immédiate : évite qu'une PWA iPhone affiche un ancien compteur ou d'anciens terrains.
    const teamTourAtOpen=S.activeTour;
    const syncSubs=previousView!=='teams'&&S.teamCompetitionId&&(hasAdminOps()||(isCoorg()&&S.myPermissions.can_generate_teams));
    if(teamTourAtOpen&&!syncSubs)loadTournament().then(()=>{if(S.lastView==='teams'&&String(S.activeTour)===String(teamTourAtOpen))renderTeams();}).catch(()=>{});
    if(syncSubs){
      const tournamentId=S.teamCompetitionId;
      syncTournamentSubstitutes(tournamentId).then(async()=>{
        if(String(S.activeTour)!==String(tournamentId))return;
        await loadTournament();renderTeams();
      }).catch(async error=>{
        console.warn('substitute synchronization',error);
        if(S.activeTour===teamTourAtOpen){await loadTournament();renderTeams();}
      });
    }
  }
  if(v==='ranking'){const host=document.querySelector('#view-ranking');if(host&&isAdmin()&&!document.getElementById('sweWrappedRankingButton')){const b=document.createElement('button');b.id='sweWrappedRankingButton';b.textContent='🏆 SWÉ Wrapped — consulter les bilans';b.style.cssText='display:block;margin:12px 0;padding:14px;background:#172033;color:#facc15;font-weight:800;border-radius:12px';b.onclick=()=>{sweWrappedPreviewButton();document.getElementById('sweWrappedPreviewButton')?.click();};host.prepend(b);}renderRanking().catch(err=>{console.error('ranking',err);let n=document.getElementById('sweRankingLoadError');if(!n&&host){n=document.createElement('p');n.id='sweRankingLoadError';host.prepend(n);}if(n)n.textContent='Impossible de charger le classement : '+(err.message||String(err));});}
  S.lastView=v;
  window.SWE_SPACES?.apply();
  if(previousView!==v)window.scrollTo({top:0,left:0,behavior:'instant'});
  if(['home','notifications','myplayer','players','coorganizers','permissions','tournaments','teams','matches','league','cooler','ranking','simple-swe'].includes(v)&&!S.publicMode){window.swePageViewContext={page:'app:'+v};document.dispatchEvent(new Event('swe:page-view'));}
}

// `start` is an entry intent, not a persistent profile preference. Keeping
// `?start=player` after the user returns to an organizer workspace made the
// next reload reopen the player profile and looked like a random switch.
function consumeStartMode(){
  try{
    const u=new URL(location.href);
    if(!u.searchParams.has('start'))return;
    u.searchParams.delete('start');
    history.replaceState({},'',u.pathname+u.search+u.hash);
  }catch(_error){}
}

// Navigation attachée immédiatement : elle reste fonctionnelle même si une
// autre partie de l'initialisation rencontre une erreur.
document.addEventListener('click',e=>{
  const tab=e.target.closest('.tab');
  if(tab && tab.dataset.view){
    e.preventDefault();
    if(tab.disabled || tab.classList.contains('disabled-tab'))return;
    setView(tab.dataset.view); return;
  }
  const go=e.target.closest('[data-go]');
  if(go && go.dataset.go){ e.preventDefault(); setView(go.dataset.go); }
});
let recoveryMode=/type=recovery/i.test(location.hash+location.search);
const APP_URL=location.origin+location.pathname.substring(0,location.pathname.lastIndexOf('/')+1);
const urlParams=new URLSearchParams(location.search);
let publicTokenFromUrl=urlParams.get('public');
const paymentDeskTokenFromUrl=(()=>{
  const fromUrl=(urlParams.get('paydesk')||'').trim();
  if(fromUrl){
    try{sessionStorage.setItem('swe_paydesk_token',fromUrl);}catch(_){}
    try{const u=new URL(location.href);u.searchParams.delete('paydesk');u.searchParams.set('paydesk_session','1');history.replaceState({},'',u.toString());}catch(_){}
    return fromUrl;
  }
  if(urlParams.get('paydesk_session')==='1'){
    try{return (sessionStorage.getItem('swe_paydesk_token')||'').trim();}catch(_){return '';}
  }
  return '';
})();
const shortCodeFromUrl=(urlParams.get('s')||'').trim().toUpperCase();
const paymentShortCodeFromUrl=(urlParams.get('pay')||'').trim().toUpperCase();
const inviteIdFromUrl=urlParams.get('invite');
const inviteEmailFromUrl=(urlParams.get('email')||'').trim().toLowerCase();
const coolerTournamentFromUrl=(urlParams.get('joinSwe')||'').trim();
const coolerOwnerFromUrl=(urlParams.get('coolerOwner')||'').trim();
const coolerActionFromUrl=(urlParams.get('coolerAction')||'').trim();
const coolerReturnFromUrl=(()=>{
  const raw=(urlParams.get('coolerReturn')||'').trim();if(!raw)return '';
  try{const u=new URL(raw,location.origin);return u.origin===location.origin&&u.searchParams.has('public')&&u.searchParams.has('tournament')?u.toString():'';}catch(_e){return '';}
})();
function coolerContinuationUrl(action){
  const q=new URLSearchParams({start:'player',joinSwe:coolerTournamentFromUrl||'',coolerOwner:coolerOwnerFromUrl||'',coolerReturn:coolerReturnFromUrl||'',coolerAction:action||coolerActionFromUrl||'login'});
  return APP_URL+'?'+q.toString();
}
function isAdmin(){return S.workspace?.role==='admin'}
function isCoorg(){return S.workspace?.role==='coorganizer'}
function hasTemporaryAdmin(){
  if(!isCoorg()||!S.myPermissions?.temporary_admin_until)return false;
  return new Date(S.myPermissions.temporary_admin_until).getTime()>Date.now();
}
function hasAdminOps(){return isAdmin()||hasTemporaryAdmin()}
function formatLabel(t){if(t?.format==='swe_crown')return '👑 Roi du terrain';if(t?.format==='fast_conquest')return '⚔️ Fast Conquête';return t?.format==='king_of_pitch'?'Roi du terrain':(t?.format==='league'?'Ligue':'Classique')}
function registrationLink(t){
  if(!t||!S.workspace?.public_token)return '';
  if(t.format!=='league'&&t.short_code)return APP_URL+'?s='+encodeURIComponent(String(t.short_code).toUpperCase());
  if(t.format==='league'){
    return APP_URL+'?public='+encodeURIComponent(S.workspace.public_token)+'&view=league-session&league='+encodeURIComponent(t.league_id||'')+'&tournament='+encodeURIComponent(t.id);
  }
  return APP_URL+'?public='+encodeURIComponent(S.workspace.public_token)+'&view=tournament&tournament='+encodeURIComponent(t.id);
}
function leagueRegistrationLink(l){
  if(!l||!S.workspace?.public_token)return '';
  return APP_URL+'?public='+encodeURIComponent(S.workspace.public_token)+'&view=league&league='+encodeURIComponent(l.id);
}
function selectedRankingSeason91(){
  const workspace=String(S.workspace?.id||'');
  if(S.rankingSeasonWorkspace!==workspace){S.rankingSeasonWorkspace=workspace;S.rankingSeasonId=null;}
  const seasons=S.seasons||[];
  const season=seasons.find(x=>String(x.id)===String(S.rankingSeasonId))||seasons.find(x=>x.is_active)||seasons[0]||null;
  S.rankingSeasonId=season?.id||null;
  return season;
}
function seasonPublicRankingLink(){
  if(!S.workspace?.public_token)return '';
  const season=selectedRankingSeason91();
  if(!season)return '';
  const linked=S.tournaments.find(x=>x.season_id===season?.id&&x.format!=='league'&&x.short_code);
  if(linked?.short_code)return APP_URL+'saison/?s='+encodeURIComponent(String(linked.short_code).toUpperCase());
  const q=new URLSearchParams({public:S.workspace.public_token});
  if(season?.id)q.set('season',season.id);
  return APP_URL+'season.html?'+q.toString();
}
function canEditCurrentMatches(){const t=currentTour();return !!t && t.status!=='finished' && (hasAdminOps()||(isCoorg()&&S.myPermissions.can_enter_scores))}
// Creating, editing or deleting a match changes the official tournament record.
// Co-organizers (including temporary admins) can enter results, but only the
// workspace administrator can alter match structure or delete a match.
function canManageMatchStructure(){const t=currentTour();return !!t && !!S.workspace}
function makeDisabledActionButton(label,title){
  const b=document.createElement('button');b.textContent=label;b.disabled=true;b.setAttribute('aria-disabled','true');
  b.className='danger disabled-action';b.style.opacity='.38';b.style.filter='grayscale(1)';b.style.cursor='not-allowed';
  b.title=title||'Action non autorisée';return b;
}
function applyPermissions(){
  const admin=isAdmin();
  const coorg=isCoorg();
  const adminOps=hasAdminOps();
  const organizerLocked=!!S.organizerAccess?.requires_subscription;
  if(organizerLocked){
    document.querySelectorAll('.tabs .tab').forEach(el=>{const v=el.dataset.view;el.style.display=(v==='home'||v==='myplayer')?'':'none';});
    document.querySelectorAll('[data-go]').forEach(el=>{const v=el.dataset.go;if(v&&v!=='home'&&v!=='myplayer')el.style.display='none';});
    return;
  }
  const canCreateTournament=adminOps||(coorg&&S.myPermissions.can_create_tournaments);
  const seasonCard=$('#seasonAdminCard');if(seasonCard)seasonCard.classList.toggle('hidden',!adminOps||!S.seasonAdminOpen);
  const tournamentCard=$('#tournamentAdminCard');if(tournamentCard)tournamentCard.classList.toggle('hidden',!canCreateTournament||!S.tournamentCreateOpen);
  const newTournamentToggle=$('#newTournamentToggle');if(newTournamentToggle)newTournamentToggle.classList.toggle('hidden',!canCreateTournament);
  const seasonSettingsToggle=$('#seasonSettingsToggle');if(seasonSettingsToggle)seasonSettingsToggle.classList.toggle('hidden',!adminOps);
  const attendanceCard=$('#attendanceAdminCard');if(attendanceCard)attendanceCard.classList.toggle('hidden',!(adminOps||coorg));
  const teamsCard=$('#teamsAdminCard');if(teamsCard)teamsCard.classList.remove('hidden');
  const teamControls=$('#teamManagementControls');
  const canManageTeams=adminOps||(coorg&&S.myPermissions.can_generate_teams);
  if(teamControls)teamControls.classList.toggle('hidden',!canManageTeams);
  const matchCreateCard=$('#matchCreateAdminCard');if(matchCreateCard)matchCreateCard.classList.toggle('hidden',!adminOps);
  const competitionEnabled=!!(S.workspaceFeatures.tournaments_enabled||S.workspaceFeatures.league_enabled);
  const thirdHalf=competitionEnabled&&!!S.workspaceFeatures.third_half_enabled;
  const topPlayerEnabled=competitionEnabled&&!!S.workspaceFeatures.player_ratings_enabled&&!!S.workspaceFeatures.top_player_enabled;
  const topPlayerCard=$('#adminTopPlayerCard');if(topPlayerCard)topPlayerCard.classList.toggle('hidden',!topPlayerEnabled);
  $('#thirdHalfTournamentCreate')?.classList.toggle('hidden',!thirdHalf||!adminOps);
  refreshTournamentThirdHalfSetup();
  $('#thirdHalfLeagueCreate')?.classList.toggle('hidden',!thirdHalf||!adminOps);
  $('#thirdHalfAdminCard')?.classList.toggle('hidden',!thirdHalf||!adminOps);
  const matchTabAllowed=adminOps||(coorg&&S.myPermissions.can_enter_scores);
  document.querySelectorAll('.tab[data-view="matches"]').forEach(el=>{
    el.style.display=matchTabAllowed?'':'none';
    el.disabled=!matchTabAllowed;
    el.title=matchTabAllowed?'Saisir les matchs':'Aucune autorisation de saisie des scores';
  });
  document.querySelectorAll('[data-go="matches"]').forEach(el=>el.style.display=matchTabAllowed?'':'none');

  document.querySelectorAll('.admin-permissions-tab').forEach(el=>{
    el.classList.remove('hidden');
    el.classList.toggle('disabled-tab',!admin);
    el.disabled=!admin;
    el.setAttribute('aria-disabled',!admin?'true':'false');
    el.title=admin?'Gérer les autorisations':'Réservé à l’administrateur';
  });
  document.querySelectorAll('.admin-coorg-tab').forEach(el=>{
    el.classList.toggle('hidden',!admin);
    el.style.display=admin?'':'none';
    el.disabled=!admin;
    el.setAttribute('aria-disabled',!admin?'true':'false');
  });
  const coorgView=$('#view-coorganizers');if(coorgView&&!admin)coorgView.classList.remove('active');
  const permView=$('#view-permissions');if(permView&&!admin)permView.classList.remove('active');
  const access=$('#adminAccessCard');if(access)access.classList.toggle('hidden',!(admin||coorg));
  const inviteControls=$('#adminInviteControls');if(inviteControls)inviteControls.classList.toggle('hidden',!(admin||(coorg&&S.myPermissions.can_invite_coorganizers)));
  const accessLegend=$('#adminAccessLegend');if(accessLegend)accessLegend.classList.toggle('hidden',!admin);
  const playerAddCard=$('#playersInput')?.closest('.card');
  if(playerAddCard)playerAddCard.classList.toggle('hidden',coorg&&!S.myPermissions.can_add_members);
  document.querySelectorAll('.tab[data-view="tournaments"]').forEach(el=>el.style.display=S.workspaceFeatures.tournaments_enabled?'':'none');
  document.querySelectorAll('.tab[data-view="league"]').forEach(el=>el.style.display=S.workspaceFeatures.league_enabled?'':'none');
  document.querySelectorAll('.tab[data-view="cooler"]').forEach(el=>{const visible=admin&&thirdHalf;el.classList.toggle('hidden',!visible);el.style.display=visible?'':'none';});
  if(!admin||!thirdHalf)$('#view-cooler')?.classList.remove('active');
  document.querySelectorAll('.tab[data-view="ranking"]').forEach(el=>el.style.display=S.workspaceFeatures.rankings_enabled?'':'none');
  document.querySelectorAll('.tab[data-view="myplayer"],[data-go="myplayer"]').forEach(el=>{el.style.display=S.playerAccountAccess?'':'none';});
  const ratingsEnabled=!!S.workspaceFeatures.player_ratings_enabled;
  document.querySelectorAll('.tab[data-view="players"]').forEach(el=>{
    const visible=admin||hasTemporaryAdmin()||(coorg&&S.myPermissions.can_view_players);
    el.style.display=visible?'':'none';
    el.textContent=ratingsEnabled?'Joueurs / Notes':'Joueurs';
  });

  $('#playersRatingIntro')?.classList.toggle('hidden',!ratingsEnabled);
  document.querySelectorAll('[data-go="tournaments"]').forEach(b=>{b.textContent=(adminOps||(coorg&&S.myPermissions.can_create_tournaments))?'📅 Nouveau tournoi':'📅 Tournois / historique'});
  document.querySelectorAll('[data-go="players"]').forEach(b=>{
    const visible=admin||hasTemporaryAdmin()||(coorg&&S.myPermissions.can_view_players);
    b.style.display=visible?'':'none';
    b.textContent=ratingsEnabled?'👥 Joueurs / Notes':'👥 Joueurs';
  });
}

function refreshTournamentThirdHalfSetup(){
  const enabled=!!S.workspaceFeatures.third_half_enabled&&$('#tourThirdHalfActive')?.checked===true;
  const mode=$('#cooler75');if(mode){mode.disabled=!enabled;mode.closest('label').hidden=!enabled;mode.closest('label').style.display=enabled?'':'none';}
  $('#tourAdminPaymentLink')?.sweEditor?.preview();
  const setup=$('#tourThirdHalfSetup');
  if(setup)setup.classList.toggle('hidden',!enabled);
  const players=(S.players||[]).filter(p=>p.active!==false).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'fr'));
  [['tourCoolerPlayer','À définir plus tard'],['tourIcePlayer','À définir plus tard']].forEach(([id,label])=>{
    const select=$('#'+id);if(!select)return;
    const value=select.value;
    select.innerHTML='<option value="">'+label+'</option>'+players.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+(p.is_group_member===false?' • Invité':'')+'</option>').join('');
    select.value=players.some(p=>String(p.id)===String(value))?value:'';
  });
}

function showRecoveryForm(){
  recoveryMode=true;
  $('#auth').classList.remove('hidden');
  $('#main').classList.add('hidden');
  $('#publicView').classList.add('hidden');
  $('#loginCard').classList.add('hidden');
  $('#resetPasswordCard').classList.remove('hidden');
  window.SWEBoot?.finish();
}
function friendlyAuthError(error){
  const m=(error?.message||String(error||'')).toLowerCase();
  if(m.includes('rate limit')) return 'Trop de demandes d’e-mail. Attends environ 1 heure avant de réessayer.';
  if(m.includes('invalid login credentials')) return 'Email ou mot de passe incorrect.';
  if(m.includes('expired')) return 'Ce lien a expiré. Demande un nouveau lien de récupération.';
  return error?.message||'Une erreur est survenue.';
}
async function authState(){
  try{const cfg=await sb.rpc('get_platform_public_settings');if(!cfg.error&&cfg.data)S.platformSettings={...S.platformSettings,...cfg.data};renderPlatformFooter();}catch(_e){}
  const consentEnabled=!!S.platformSettings.consent_gate_enabled;
  $('#signupConsentRow')?.classList.toggle('hidden',!consentEnabled);
  const coolerCard=$('#coolerAccountCard');
  if(coolerCard){
    const active=!!(coolerTournamentFromUrl&&coolerReturnFromUrl);
    coolerCard.classList.toggle('hidden',!active);
    if(active){
      $('#coolerAccountTitle').textContent=(coolerOwnerFromUrl||'Tu')+', configure ta glacière';
      $('#coolerAccountText').textContent='Crée gratuitement ton compte joueur ou connecte-toi. Ton profil sera rattaché de façon sécurisée à cette mission. Aucun abonnement organisateur n’est nécessaire.';
      $('#signup')?.classList.toggle('primary',coolerActionFromUrl==='signup');
      $('#login')?.classList.toggle('primary',coolerActionFromUrl!=='signup');
    }
  }
  if(paymentShortCodeFromUrl){
    try{
      const {data,error}=await sb.rpc('resolve_payment_desk_short_link',{p_code:paymentShortCodeFromUrl});
      if(error)throw error;
      if(!data?.token)throw new Error('Lien d’encaissement invalide ou expiré.');
      await bootPaymentDesk(data.token);
    }catch(e){
      $('#auth').classList.add('hidden');$('#main').classList.add('hidden');$('#publicView').classList.remove('hidden');
      $('#publicView').innerHTML='<header class="top"><h1><img src="./favicon.png?v=4100" class="brand-mark" alt="SWÉ">SWÉ TOURNAMENT 5/5</h1></header><div class="card"><h2>Lien d’encaissement indisponible</h2><p class="muted">'+esc(e.message||e)+'</p></div>';
    }
    return;
  }
  if(paymentDeskTokenFromUrl){
    await bootPaymentDesk(paymentDeskTokenFromUrl);
    return;
  }
  if(shortCodeFromUrl==='TEST22'&&!publicTokenFromUrl){
    window.__sweResolvedShortLink={tournament:crypto.randomUUID(),view:'tournament',league:''};
    publicTokenFromUrl=crypto.randomUUID();
    await bootPublic(publicTokenFromUrl);return;
  }
  if(shortCodeFromUrl&&!publicTokenFromUrl){
    try{
      const {data,error}=await sb.rpc('resolve_public_tournament_short_link',{p_code:shortCodeFromUrl});
      if(error)throw error;
      if(!data?.public_token||!data?.tournament_id)throw new Error('Lien court invalide ou expiré.');
      publicTokenFromUrl=data.public_token;
      urlParams.set('public',data.public_token);
      urlParams.set('tournament',data.tournament_id);
      urlParams.set('view',data.view||'tournament');
      if(data.league_id)urlParams.set('league',data.league_id);
      // Keep the visible ?s= URL unchanged; bootPublic reads the resolved context below.
      window.__sweResolvedShortLink={
        tournament:String(data.tournament_id),
        view:String(data.view||'tournament'),
        league:data.league_id?String(data.league_id):''
      };
    }catch(e){
      $('#auth').classList.add('hidden');
      $('#main').classList.add('hidden');
      $('#publicView').classList.remove('hidden');
      $('#publicView').innerHTML='<header class="top"><h1><img src="./favicon.png?v=4100" class="brand-mark" alt="SWÉ">SWÉ TOURNAMENT 5/5</h1></header><div class="card"><h2>Lien indisponible</h2><p class="muted">'+esc(e.message||e)+'</p></div>';
      return;
    }
  }
  if(publicTokenFromUrl){
    await bootPublic(publicTokenFromUrl);
    return;
  }
  const {data}=await sb.auth.getSession();
  S.session=data.session;
  if(!S.session&&!recoveryMode&&!publicTokenFromUrl&&!paymentShortCodeFromUrl&&!inviteIdFromUrl&&!new URLSearchParams(location.search).has('signup')&&!coolerReturnFromUrl){try{sessionStorage.removeItem('swe_auth_app_return_v53')}catch(_){}location.replace('/connexion.html'+location.search);return;}
  if(S.session&&coolerTournamentFromUrl&&coolerReturnFromUrl){
    try{
      await sb.rpc('ensure_my_global_player_profile',{p_display_name:null});
      const claim=await sb.rpc('request_my_third_half_owner_link_v1',{p_tournament_id:coolerTournamentFromUrl});
      const target=new URL(coolerReturnFromUrl);
      if(claim.error)target.searchParams.set('coolerLink','error');
      else if(claim.data?.status==='pending')target.searchParams.set('coolerLink','pending');
      else target.searchParams.delete('coolerLink');
      location.replace(target.toString());return;
    }catch(_e){const target=new URL(coolerReturnFromUrl);target.searchParams.set('coolerLink','error');location.replace(target.toString());return;}
  }
  if(S.session?.user?.id)window.SWEJournalSession?.(sb,S.session.user.id);
  const oauthProvider=new URLSearchParams(location.search).get('provider');
  if(!S.session&&(oauthProvider==='google'||oauthProvider==='apple')){
    const u=new URL(location.href);u.searchParams.delete('provider');history.replaceState({},'',u.toString());
    await startSocialAuth(oauthProvider);return;
  }
  if(S.session&&new URLSearchParams(location.search).has('oauth')){const u=new URL(location.href);u.searchParams.delete('oauth');history.replaceState({},'',u.toString());}
  if(recoveryMode){showRecoveryForm();return}
  $('#loginCard').classList.remove('hidden');
  sweWrappedAuthForm();
  $('#resetPasswordCard').classList.add('hidden');
  const loginEmailFromUrl=new URLSearchParams(location.search).get('email');
  if(loginEmailFromUrl&&!$('#email').value)$('#email').value=loginEmailFromUrl;
  const landing=$('#inviteLandingCard');
  if(landing){
    landing.classList.toggle('hidden',!inviteIdFromUrl);
    if(inviteIdFromUrl){
      $('#inviteLandingText').innerHTML='Tu as été invité comme <b>co-organisateur</b>.'+(inviteEmailFromUrl?' Utilise l’adresse <b>'+esc(inviteEmailFromUrl)+'</b>.':'');
      if(inviteEmailFromUrl&&!$('#email').value)$('#email').value=inviteEmailFromUrl;
    }
  }
  if(S.session&&$('#main').classList.contains('hidden')&&$('#consentGate')?.classList.contains('hidden'))window.SWEBoot?.begin();
  $('#auth').classList.toggle('hidden',!!S.session);
  $('#main').classList.toggle('hidden',!S.session);
  if(!S.session)window.SWEBoot?.finish();
  if(S.session){
    try{
      const consent=consentEnabled?await sb.rpc('get_my_swe_consent_status'):{error:null,data:{accepted:true}};
      if(consentEnabled&&!consent.error&&consent.data?.accepted!==true){
        $('#main').classList.add('hidden');
        $('#auth').classList.add('hidden');
        $('#consentGate')?.classList.remove('hidden');
        window.SWEBoot?.finish();
        return;
      }
      await boot();
    }catch(error){toast('Connexion OK, mais chargement impossible : '+(error?.message||error))}
  }
}
$('#login').onclick=async()=>{
  const email=$('#email').value.trim().toLowerCase();
  if(inviteEmailFromUrl&&email!==inviteEmailFromUrl)return toast('Cette invitation est prévue pour '+inviteEmailFromUrl);
  const button=$('#login'),label=button?.textContent||'Se connecter';
  if(button){button.disabled=true;button.textContent='Connexion…'}
  try{
    const {error}=await sb.auth.signInWithPassword({email,password:$('#password').value});
    if(error)toast(friendlyAuthError(error));else await authState();
  }catch(error){
    toast('Connexion impossible : '+friendlyAuthError(error));
  }finally{
    if(button){button.disabled=false;button.textContent=label}
  }
};
$('#signup').onclick=async()=>{
  $('#footballSignup80').hidden=false;
  if(!$('#level80').reportValidity()){ $('#level80').focus();return }
  const email=$('#email').value.trim().toLowerCase();
  if(S.platformSettings.consent_gate_enabled&&!$('#signupConsent')?.checked)return toast('Tu dois accepter les conditions SWÉ Tournament pour créer ton compte.');
  if(inviteEmailFromUrl&&email!==inviteEmailFromUrl)return toast('Utilise l’adresse e-mail indiquée dans l’invitation : '+inviteEmailFromUrl);
  const wi=sweWrappedIntent();const wrappedReturn=wi?APP_URL+'?'+new URLSearchParams({start:'player',wrappedPlayer:wi.id,wrappedName:wi.name,wrappedCode:wi.code}):null;
  const redirect=inviteIdFromUrl?APP_URL+'?invite='+encodeURIComponent(inviteIdFromUrl)+'&email='+encodeURIComponent(email):(coolerReturnFromUrl?coolerContinuationUrl('login'):(wrappedReturn||APP_URL));
  const {data,error}=await sb.auth.signUp({email,password:$('#password').value,options:{emailRedirectTo:redirect,data:{swe_level10:Number($("#level80").value),...(S.platformSettings.consent_gate_enabled?{swe_consent_accepted:true,swe_terms_version:'2026-09-05-beta',swe_privacy_version:'2026-09-05-beta'}:{})}}});
  if(error)return toast(friendlyAuthError(error));
  toast(data.session?'Compte créé. Ton ID SWÉ est rattaché à ton email.':'Compte créé : vérifie ton email puis reconnecte-toi avec la même adresse. Ton ID SWÉ sera retrouvé automatiquement.');
};
$('#authGoogle').onclick=()=>startSocialAuth('google');
$('#authApple').onclick=()=>startSocialAuth('apple');
async function startSocialAuth(provider){
  const wi=sweWrappedIntent();const redirectTo=coolerReturnFromUrl?coolerContinuationUrl('login'):wi?APP_URL+'?'+new URLSearchParams({start:'player',wrappedPlayer:wi.id,wrappedName:wi.name,wrappedCode:wi.code,oauth:'done'}):APP_URL+'?oauth=done';
  const {error}=await sb.auth.signInWithOAuth({provider,options:{redirectTo}});
  if(error)toast('Connexion '+(provider==='google'?'Google':'Apple')+' indisponible pour le moment : '+friendlyAuthError(error));
}
$('#forgotPassword').onclick=async()=>{
  const email=$('#email').value.trim();
  if(!email)return toast('Entre d’abord ton adresse email.');
  $('#forgotPassword').disabled=true;
  const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:APP_URL});
  $('#forgotPassword').disabled=false;
  if(error)return toast(friendlyAuthError(error));
  toast('Email envoyé. Ouvre le lien reçu pour choisir un nouveau mot de passe.');
};
$('#updatePassword').onclick=async()=>{
  const p1=$('#newPassword').value,p2=$('#confirmNewPassword').value;
  if(p1.length<8)return toast('Le mot de passe doit contenir au moins 8 caractères.');
  if(p1!==p2)return toast('Les deux mots de passe ne correspondent pas.');
  $('#updatePassword').disabled=true;
  const {error}=await sb.auth.updateUser({password:p1});
  $('#updatePassword').disabled=false;
  if(error)return toast(friendlyAuthError(error));
  recoveryMode=false;
  $('#newPassword').value='';$('#confirmNewPassword').value='';
  history.replaceState({},'',location.pathname);
  toast('Mot de passe modifié avec succès.');
  await authState();
};
$('#logout').onclick=async()=>{await sb.auth.signOut();location.reload()};
$('#consentLogout').onclick=async()=>{await sb.auth.signOut();location.reload()};
$('#acceptLegacyConsent').onclick=async()=>{
  if(!$('#legacyConsentCheck')?.checked)return toast('Coche la case pour confirmer ton accord.');
  const b=$('#acceptLegacyConsent');b.disabled=true;
  const {error}=await sb.rpc('accept_current_swe_terms');
  b.disabled=false;if(error)return toast(error.message);
  window.SWEBoot?.begin();
  $('#consentGate')?.classList.add('hidden');$('#main').classList.remove('hidden');
  await boot();toast('Conditions acceptées ✅');
};



function renderSuperAdminVenues(){
  const box=$('#saVenueList');if(!box)return;
  box.innerHTML='';
  const complexes=(S.sportsComplexes||[]).slice().sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)||String(a.name).localeCompare(String(b.name)));
  if(!complexes.length){box.innerHTML='<p class="muted">Aucun complexe enregistré.</p>';return}
  complexes.forEach(c=>{
    const d=document.createElement('div');d.className='player';d.style.marginBottom='12px';
    const pitches=(S.sportsPitches||[]).filter(p=>p.complex_id===c.id);
    d.innerHTML=
      '<div class="grid g3">'+
        '<input data-complex-name value="'+esc(c.name)+'" placeholder="Nom du complexe">'+
        '<input data-complex-city value="'+esc(c.city||'')+'" placeholder="Ville / commune">'+'<div class="grid g2"><input data-complex-sunday type="number" min="0" step="0.5" value="'+(Number(c.onsite_sunday_price_cents||0)/100)+'" placeholder="Dimanche €"><input data-complex-weekday type="number" min="0" step="0.5" value="'+(Number(c.onsite_weekday_price_cents||0)/100)+'" placeholder="Semaine €"></div>'+
        '<label class="player row" style="justify-content:flex-start"><input data-complex-active type="checkbox" style="width:auto" '+(c.active!==false?'checked':'')+'><span>Actif</span></label>'+
      '</div>'+
      (venueMeta(c)?'<div class="muted" style="margin-top:7px;padding:8px 10px;background:#f7fbf8;border-radius:10px"><b>'+esc(venueMeta(c).type)+'</b> • '+esc(venueMeta(c).hours)+'</div>':'')+
      '<div class="row" style="margin-top:8px;flex-wrap:wrap"><button data-complex-save class="primary">💾 Enregistrer le complexe</button><button data-complex-delete class="danger">Supprimer</button></div>'+
      '<div style="height:1px;background:#e8ecef;margin:12px 0"></div>'+
      '<b>Terrains</b><div data-pitch-list style="margin-top:8px"></div>'+
      '<div class="row" style="margin-top:8px"><input data-new-pitch placeholder="Nom du nouveau terrain" style="flex:1"><button data-add-pitch>+ Terrain</button></div>';
    const plist=d.querySelector('[data-pitch-list]');
    plist.innerHTML=pitches.map(p=>'<div class="row player" data-pitch-id="'+p.id+'" style="margin:5px 0"><input data-pitch-name value="'+esc(p.name)+'" style="flex:1"><label class="row" style="gap:5px"><input data-pitch-active type="checkbox" style="width:auto" '+(p.active!==false?'checked':'')+'> Actif</label><button data-pitch-save>Enregistrer</button><button data-pitch-delete class="danger">Supprimer</button></div>').join('')||'<div class="muted">Aucun terrain.</div>';
    d.querySelector('[data-complex-save]').onclick=async()=>{
      const {error}=await sb.rpc('super_admin_manage_sports_complex',{p_action:'update',p_id:c.id,p_name:d.querySelector('[data-complex-name]').value.trim(),p_city:d.querySelector('[data-complex-city]').value.trim()||null,p_active:d.querySelector('[data-complex-active]').checked});
      if(error)return toast(error.message);await loadSportsVenues();toast('Complexe mis à jour ✅');
    };
    d.querySelector('[data-complex-delete]').onclick=async()=>{
      if(!confirm('Supprimer définitivement le complexe « '+c.name+' » ?'))return;
      const {error}=await sb.rpc('super_admin_manage_sports_complex',{p_action:'delete',p_id:c.id});
      if(error)return toast(error.message);await loadSportsVenues();toast('Complexe supprimé.');
    };
    d.querySelector('[data-add-pitch]').onclick=async()=>{
      const name=d.querySelector('[data-new-pitch]').value.trim();if(!name)return toast('Indique le nom du terrain.');
      const {error}=await sb.rpc('super_admin_manage_sports_pitch',{p_action:'create',p_complex_id:c.id,p_name:name,p_active:true});
      if(error)return toast(error.message);await loadSportsVenues();toast('Terrain ajouté ✅');
    };
    plist.querySelectorAll('[data-pitch-id]').forEach(row=>{
      const pid=row.dataset.pitchId;
      row.querySelector('[data-pitch-save]').onclick=async()=>{
        const {error}=await sb.rpc('super_admin_manage_sports_pitch',{p_action:'update',p_id:pid,p_complex_id:c.id,p_name:row.querySelector('[data-pitch-name]').value.trim(),p_active:row.querySelector('[data-pitch-active]').checked});
        if(error)return toast(error.message);await loadSportsVenues();toast('Terrain mis à jour ✅');
      };
      row.querySelector('[data-pitch-delete]').onclick=async()=>{
        if(!confirm('Supprimer définitivement ce terrain ?'))return;
        const {error}=await sb.rpc('super_admin_manage_sports_pitch',{p_action:'delete',p_id:pid});
        if(error)return toast(error.message);await loadSportsVenues();toast('Terrain supprimé.');
      };
    });
    box.appendChild(d);
  });
}
async function loadSuperAdminWorkspaces(){
  const {data,error}=await sb.rpc('super_admin_get_workspaces_v5');
  if(error){toast(error.message);return}
  S.superWorkspaces=Array.isArray(data)?data:[];
  const accountAccesses=await sb.rpc('super_admin_get_account_workspace_accesses');
  S.superAccountAccesses=accountAccesses.error?[]:(Array.isArray(accountAccesses.data)?accountAccesses.data:[]);
  const requests=await sb.rpc('super_admin_get_coorganizer_quota_requests');
  S.superCoorgQuotaRequests=requests.error?[]:(Array.isArray(requests.data)?requests.data:[]);
  const players=await sb.rpc('super_admin_get_players_directory_v3');
  S.superPlayers=players.error?[]:(Array.isArray(players.data)?players.data:[]);
  const playerAccess=await sb.rpc('super_admin_get_player_account_access_v1');
  S.superPlayerAccountAccess=playerAccess.error?[]:(Array.isArray(playerAccess.data)?playerAccess.data:[]);
  const signupRequests=await sb.rpc('super_admin_get_player_signup_requests');
  S.superSignupRequests=signupRequests.error?[]:(Array.isArray(signupRequests.data)?signupRequests.data:[]);
  const disputes=await sb.rpc('super_admin_get_identity_disputes');
  S.superIdentityDisputes=disputes.error?[]:(Array.isArray(disputes.data)?disputes.data:[]);
  const platform=await sb.rpc('super_admin_get_platform_settings');
  if(!platform.error&&platform.data)S.platformSettings={...S.platformSettings,...platform.data};[['saFooterCompany','footer_company_name'],['saFooterEmail','footer_contact_email'],['saFooterLegalText','footer_legal_text'],['saFooterLegalUrl','footer_legal_url'],['saFooterPrivacyUrl','footer_privacy_url'],['saFooterTermsUrl','footer_terms_url']].forEach(([i,k])=>{if($('#'+i))$('#'+i).value=S.platformSettings[k]||''});if($('#saFooterEnabled'))$('#saFooterEnabled').checked=S.platformSettings.footer_enabled!==false;renderPlatformFooter();
  const consentToggle=$('#saConsentGateEnabled');if(consentToggle)consentToggle.checked=!!S.platformSettings.consent_gate_enabled;
  const consentLabel=$('#saConsentGateLabel');if(consentLabel)consentLabel.textContent=S.platformSettings.consent_gate_enabled?'Visible / obligatoire':'Masqué';
  renderSuperAdminWorkspaces();
  renderSuperAdminPlayers();
  renderSuperAdminSignupRequests();
  renderSuperAdminIdentityDisputes();
}
function playerActivationLink(token){return 'https://swetournament.fr/?activate='+encodeURIComponent(token||'');}
function signupInviteMessage(r){return 'Salut '+(r.display_name||'')+' 👋\n\nTon inscription SWÉ Tournament est prête. Active ton compte avec ce lien :\n'+playerActivationLink(r.activation_token)+'\n\nCe lien est personnel. Une fois le compte activé, tu pourras retrouver ton ID SWÉ et tes performances.';}
function renderSuperAdminSignupRequests(){
  const box=$('#saSignupRequestsList');if(!box)return;
  const rows=(S.superSignupRequests||[]).filter(r=>r.status==='pending');
  const pill=$('#saSignupRequestsCount');if(pill)pill.textContent=rows.length+' en attente';
  if(!rows.length){box.innerHTML='<div class="muted">Aucune demande d’inscription en attente.</div>';return;}
  box.innerHTML=rows.map(r=>{
    const link=playerActivationLink(r.activation_token),msg=signupInviteMessage(r);
    const mailSubject=encodeURIComponent('Activation de ton compte SWÉ Tournament');
    const mailBody=encodeURIComponent(msg);
    const waPhone=String(r.phone_number||'').replace(/[^0-9]/g,'');
    const waHref=waPhone?'https://wa.me/'+waPhone+'?text='+encodeURIComponent(msg):'';
    return '<div class="sa-signup-request">'+
      '<div class="sa-signup-request-main"><b>'+esc(r.display_name)+'</b><div class="muted">📧 '+esc(r.email)+(r.phone_number?' • 📱 '+esc(r.phone_number):'')+'</div><div class="small muted">Demandé le '+new Date(r.created_at).toLocaleString('fr-FR')+'</div></div>'+
      '<div class="sa-activation-link"><span>Lien d’activation</span><code>'+esc(link)+'</code></div>'+
      '<div class="sa-signup-actions">'+
        '<button type="button" data-copy-signup-link="'+esc(r.id)+'">📋 Copier le lien</button>'+
        '<a class="buttonlike" href="mailto:'+encodeURIComponent(r.email)+'?subject='+mailSubject+'&body='+mailBody+'">✉️ Préparer l’e-mail</a>'+
        (waHref?'<a class="buttonlike wa" target="_blank" rel="noopener" href="'+esc(waHref)+'">💬 WhatsApp</a>':'<button type="button" disabled title="Aucun téléphone renseigné">💬 WhatsApp</button>')+
        '<button type="button" data-copy-signup-message="'+esc(r.id)+'">📝 Copier le message</button>'+
        '<button type="button" data-regenerate-signup="'+esc(r.id)+'">↻ Nouveau lien</button>'+
      '</div></div>';
  }).join('');
}

function renderSuperAdminIdentityDisputes(){
  const box=$('#saIdentityDisputesList');if(!box)return;const rows=S.superIdentityDisputes||[];const pill=$('#saIdentityDisputeCount');if(pill)pill.textContent=rows.length+' litige'+(rows.length>1?'s':'');
  if(!rows.length){box.innerHTML='<div class="muted">Aucun conflit d’identité en attente.</div>';return;}
  box.innerHTML=rows.map(r=>'<div class="identity-dispute-row"><div><b>'+esc(r.player_name)+'</b><div class="muted">'+esc(r.workspace_name)+' • signalé le '+new Date(r.created_at).toLocaleString('fr-FR')+'</div><div class="small" style="margin-top:5px"><b>Compte déjà lié :</b> '+esc(r.conflict_player_id||'—')+' • '+esc(r.conflict_email||'—')+'<br><b>Nouveau demandeur :</b> '+esc(r.claimant_player_id||'—')+' • '+esc(r.claimant_email||'—')+'</div></div><div class="identity-dispute-actions"><button data-resolve-identity="existing_valid" data-claim-id="'+esc(r.claim_id)+'">Garder le compte existant</button><button data-resolve-identity="claimant_valid" data-claim-id="'+esc(r.claim_id)+'">Valider le demandeur</button><button data-resolve-identity="no_fraud" data-claim-id="'+esc(r.claim_id)+'">Lever le blocage sans liaison</button></div></div>').join('');
}

function renderSuperAdminPlayers(){
  const box=$('#saPlayersList');if(!box)return;
  const all=S.superPlayers||[];
  const q=($('#saSearchPlayer')?.value||'').trim().toLowerCase();
  const rows=all.filter(r=>!q||[r.display_name,r.public_player_id,r.email,r.phone_number,r.home_area].some(v=>String(v||'').toLowerCase().includes(q)));
  const pill=$('#saPlayersCountPill');if(pill)pill.textContent=all.length+' profil'+(all.length>1?'s':'');
  const stats=$('#saPlayerStats');if(stats)stats.innerHTML=
    '<div><span>👤</span><b>'+all.length+'</b><small>Identités SWÉ</small></div>'+
    '<div><span>✅</span><b>'+all.filter(r=>r.consent_accepted).length+'</b><small>Consentements à jour</small></div>'+
    '<div><span>⏳</span><b>'+all.filter(r=>!r.consent_accepted).length+'</b><small>À régulariser</small></div>'+
    '<div><span>🌍</span><b>'+all.filter(r=>r.discoverable).length+'</b><small>Disponibles annuaire</small></div>';
  box.innerHTML='';
  if(!rows.length){box.innerHTML='<div class="muted">Aucun joueur ne correspond à la recherche.</div>';return;}
  const accessByPlayer=new Map((S.superPlayerAccountAccess||[]).map(a=>[String(a.global_player_id),a]));
  box.innerHTML=rows.map(r=>{const links=Array.isArray(r.staff_links)?r.staff_links:[],access=accessByPlayer.get(String(r.global_player_id)),enabled=!!access?.enabled;return '<div class="sa-player-row">'+
    '<div class="sa-player-main"><div class="row" style="justify-content:flex-start;gap:7px;flex-wrap:wrap"><b>'+esc(r.display_name||'Joueur SWÉ')+'</b><span class="player-id-mini">'+esc(r.public_player_id||'—')+'</span><span class="guest-badge '+(r.consent_accepted?'consent-ok':'consent-pending')+'">'+(r.consent_accepted?'CONSENTEMENT OK':'À VALIDER')+'</span><span class="guest-badge identity-'+esc(r.identity_status||'active')+'">'+((r.identity_status||'active')==='active'?'IDENTITÉ OK':(r.identity_status==='review'?'VÉRIFICATION':'SUSPENDU'))+'</span></div>'+
    '<div class="muted">📧 '+esc(r.email||'—')+(r.phone_number?' • 📱 '+esc(r.phone_number):'')+(r.home_area?' • 📍 '+esc(r.home_area):'')+'</div></div>'+
    '<div class="sa-player-meta"><span><b>'+Number(r.groups_count||0)+'</b> groupe(s)</span><span><b>'+Number(r.local_profiles_count||0)+'</b> profil(s) lié(s)</span><span>'+(r.is_public?'🌐 Public':'🔒 Privé')+'</span><span>'+(r.discoverable?'🔎 Annuaire':'Annuaire désactivé')+'</span></div>'+     '<div class="row" style="justify-content:flex-start;gap:9px;margin:8px 0"><button type="button" data-sa-player-account-access="'+esc(access?.user_id||'')+'" data-next="'+(!enabled)+'" '+(!access?.user_id?'disabled':'')+' class="'+(enabled?'primary':'')+'">'+(enabled?'✓ Compte joueur autorisé':'Autoriser le compte joueur')+'</button><span class="guest-badge">'+(enabled?'ACCÈS TEST ACTIF':'ACCÈS FERMÉ')+'</span></div>'+
    (links.length?'<div class="sa-staff-links"><b>🔗 Liaison organisateur / membre</b>'+links.map(l=>'<div class="sa-staff-link"><span><b>'+esc(l.player_name)+'</b> • '+esc(l.workspace_name)+' <small>('+esc(l.role)+')</small></span><button class="danger" data-sa-unlink-staff data-workspace-id="'+esc(l.workspace_id)+'" data-user-id="'+esc(l.user_id)+'" data-player-id="'+esc(l.player_id)+'" data-player-name="'+esc(l.player_name)+'">Délier</button></div>').join('')+'</div>':'')+
    (r.consent_accepted_at?'<div class="small muted">Consentement : '+new Date(r.consent_accepted_at).toLocaleString('fr-FR')+'</div>':'')+
  '</div>'}).join('');
}

function renderSuperAdminWorkspaces(){
  const box=$('#saWorkspaceList');if(!box)return;
  const q=($('#saSearchWorkspace')?.value||'').trim().toLowerCase();
  const mode=$('#saWorkspaceFilter')?.value||'all';
  const all=S.superWorkspaces||[];
  const matchesMode=w=>{
    const paid=['standard','pro'].includes(String(w.subscription_plan||'free'))||!!w.special_access_enabled;
    const trial=!!w.trial_ends_at&&new Date(w.trial_ends_at)>new Date();
    if(mode==='paid')return paid;
    if(mode==='trial')return trial&&!paid;
    if(mode==='free')return !paid;
    if(mode==='multi'){
      const a=(S.superAccountAccesses||[]).filter(x=>String(x.user_id)===String(w.owner_user_id));
      return a.filter(x=>x.role==='admin').length>1||a.filter(x=>x.role==='coorganizer').length>0;
    }
    if(mode==='suspended')return !w.public_enabled;
    return true;
  };
  const rows=all.filter(w=>matchesMode(w)&&(!q||
    String(w.workspace_name||'').toLowerCase().includes(q)||
    String(w.owner_email||'').toLowerCase().includes(q)||
    String(w.admin_first_name||'').toLowerCase().includes(q)||
    String(w.admin_last_name||'').toLowerCase().includes(q)||
    String(w.admin_phone||'').toLowerCase().includes(q)));

  const owners=new Map();all.forEach(w=>owners.set(String(w.owner_user_id),w));
  const accessRows=S.superAccountAccesses||[];
  const accessByUser=new Map();
  accessRows.forEach(a=>{const k=String(a.user_id||'');if(!accessByUser.has(k))accessByUser.set(k,[]);accessByUser.get(k).push(a);});
  if($('#saTotalSpaces'))$('#saTotalSpaces').textContent=all.length;
  if($('#saActiveSpaces'))$('#saActiveSpaces').textContent=all.filter(w=>w.public_enabled).length;

  if($('#saSuspendedSpaces'))$('#saSuspendedSpaces').textContent=all.filter(w=>!w.public_enabled).length;
  if($('#saTotalPlayers'))$('#saTotalPlayers').textContent=all.reduce((n,w)=>n+Number(w.active_players||0),0);
  if($('#saTotalCompetitions'))$('#saTotalCompetitions').textContent=all.reduce((n,w)=>n+Number(w.tournament_count||0)+Number(w.league_count||0),0);
  if($('#saPaidSpaces'))$('#saPaidSpaces').textContent=all.filter(w=>['standard','pro'].includes(String(w.subscription_plan||'free'))||w.special_access_enabled).length;
  if($('#saTotalOrganizers'))$('#saTotalOrganizers').textContent=owners.size;
  if($('#saMultiOrganizers'))$('#saMultiOrganizers').textContent=[...owners.keys()].filter(uid=>{
    const a=accessByUser.get(uid)||[];
    return a.filter(x=>x.role==='admin').length>1||a.filter(x=>x.role==='coorganizer').length>0;
  }).length;

  box.innerHTML='';
  if(!rows.length){box.innerHTML='<p class="muted">'+(q?'Aucun espace ne correspond à la recherche.':'Aucun espace dans ce filtre.')+'</p>';return}

  const ownerBodies=new Map();
  const ensureOwnerGroup=w=>{
    const key=String(w.owner_user_id||w.owner_email||'unknown');
    if(ownerBodies.has(key))return ownerBodies.get(key);
    const accesses=accessByUser.get(String(w.owner_user_id))||[];
    const administered=accesses.filter(a=>a.role==='admin');
    const coManaged=accesses.filter(a=>a.role==='coorganizer');
    const owned=Number(w.owner_owned_spaces||0),limit=Number(w.owner_free_workspace_limit||1);
    const g=document.createElement('details');g.className='sa-owner-group';g.open=!!q||mode==='multi';
    const display=([w.admin_first_name,w.admin_last_name].filter(Boolean).join(' ')||w.owner_email||'Organisateur');
    const accessHtml='<div class="sa-account-access-map"><div class="sa-access-column"><b>👑 Groupes administrés</b>'+(administered.length?administered.map(a=>'<span><strong>'+esc(a.workspace_name)+'</strong><small>'+(a.is_owner?'Propriétaire':'Administrateur')+'</small></span>').join(''):'<span class="muted">Aucun</span>')+'</div><div class="sa-access-column"><b>🛠️ Groupes co-gérés</b>'+(coManaged.length?coManaged.map(a=>'<span><strong>'+esc(a.workspace_name)+'</strong><small>Co-gestionnaire uniquement</small></span>').join(''):'<span class="muted">Aucun</span>')+'</div></div>';
    g.innerHTML='<summary><span><b>👤 '+esc(display)+'</b><small>'+esc(w.owner_email||'')+'</small></span><span class="sa-owner-badges"><em>👑 '+administered.length+' administré'+(administered.length>1?'s':'')+'</em><em>🛠️ '+coManaged.length+' co-géré'+(coManaged.length>1?'s':'')+'</em><em class="'+(limit>1?'special':'')+'">Créations gratuites : '+owned+' / '+limit+'</em></span></summary>'+accessHtml+'<div class="sa-owner-tools"><div><b>Limite de groupes créés gratuitement</b><div class="muted small">Les groupes où ce compte est seulement co-gestionnaire ne comptent jamais dans cette limite.</div></div><input data-owner-limit type="number" min="1" max="100" value="'+limit+'"><input data-owner-note value="'+esc(w.owner_limit_note||'')+'" placeholder="Motif / note interne"><button data-owner-save>💾 Autoriser</button></div><div class="sa-owner-workspaces"></div>';
    const body=g.querySelector('.sa-owner-workspaces');
    g.querySelector('[data-owner-save]').onclick=async()=>{
      const btn=g.querySelector('[data-owner-save]'),val=Math.max(1,Number(g.querySelector('[data-owner-limit]').value)||1),note=g.querySelector('[data-owner-note]').value.trim();
      btn.disabled=true;const {error}=await sb.rpc('super_admin_set_organizer_free_workspace_limit',{p_user_id:w.owner_user_id,p_limit:val,p_note:note||null});btn.disabled=false;
      if(error)return toast(error.message);toast('Limite organisateur mise à jour ✅');await loadSuperAdminWorkspaces();
    };
    box.appendChild(g);ownerBodies.set(key,body);return body;
  };

  rows.forEach(w=>{
    const d=document.createElement('div');d.className='sa-workspace-card';
    const created=w.created_at?new Date(w.created_at).toLocaleDateString('fr-FR'):'—';
    d.innerHTML=
      '<div class="row" style="align-items:flex-start;gap:12px;flex-wrap:wrap">'+
        '<span style="flex:1;min-width:220px">'+
          '<div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap"><b style="font-size:1.08rem">'+esc(w.workspace_name)+'</b><span class="guest-badge">'+(w.public_enabled?'ACTIF':'SUSPENDU')+'</span></div>'+
          '<div class="muted" style="margin-top:4px">👤 Administrateur : <b>'+esc(([w.admin_first_name,w.admin_last_name].filter(Boolean).join(' ')||w.owner_email||'Non renseigné'))+'</b></div>'+
          '<div class="muted">📧 '+esc(w.owner_email||'Email indisponible')+(w.admin_phone?' • 📱 '+esc(w.admin_phone):'')+'</div>'+
          '<div class="muted">Créé le '+esc(created)+'</div>'+
        '</span>'+
      '</div>'+
      '<div class="grid g3" style="margin-top:12px">'+
        '<div class="player"><div class="muted">Membres actifs</div><b>'+Number(w.active_players||0)+'</b></div>'+
        '<div class="player"><div class="muted">Co-gestionnaires</div><b>'+Number(w.active_coorganizers||0)+' / '+Number(w.max_coorganizers||0)+'</b><div class="muted small">'+Number(w.base_max_coorganizers||0)+' offert(s) + '+Number(w.paid_coorganizers||0)+' acheté(s)</div></div>'+
        '<div class="player"><div class="muted">Compétitions</div><b>'+Number(w.tournament_count||0)+' tournoi(x) • '+Number(w.league_count||0)+' ligue(s)</b></div>'+
      '</div>'+
      '<div style="height:1px;background:#e8ecef;margin:14px 0"></div>'+
      '<div class="grid g2">'+
        '<label><span class="muted">Nom de l’espace</span><input data-sa-name value="'+esc(w.workspace_name)+'"></label>'+
        '<label><span class="muted">Email administrateur</span><input readonly value="'+esc(w.owner_email||'')+'" style="opacity:.75"></label>'+
      '</div>'+
      '<div class="grid g3" style="margin-top:10px">'+
        '<label><span class="muted">Prénom administrateur</span><input data-sa-first-name value="'+esc(w.admin_first_name||'')+'" placeholder="Prénom"></label>'+
        '<label><span class="muted">Nom administrateur</span><input data-sa-last-name value="'+esc(w.admin_last_name||'')+'" placeholder="Nom"></label>'+
        '<label><span class="muted">Téléphone administrateur</span><input data-sa-phone type="tel" inputmode="tel" value="'+esc(w.admin_phone||'')+'" placeholder="Téléphone"></label>'+
      '</div>'+
      '<div class="row" style="margin-top:8px"><button data-sa-save-profile>💾 Enregistrer nom / prénom</button><span class="muted">Modifie uniquement l’identité affichée de l’administrateur, sans changer son compte de connexion.</span></div>'+
      '<div class="grid g3" style="margin-top:10px">'+
        '<label><span class="muted">Co-gestionnaires offerts par le Super Admin</span><input data-sa-max type="number" min="0" max="1000" value="'+Number((w.base_max_coorganizers ?? 0) || 0)+'"><small class="muted">S’ajoutent aux accès achetés par le client.</small></label>'+
        '<div class="player" style="background:#f0fdf4;border-color:#bbf7d0"><b>🎁 '+Number(w.base_max_coorganizers||0)+' offert(s) • 💳 '+Number(w.paid_coorganizers||0)+' acheté(s)</b><div class="muted" style="margin-top:4px">Capacité totale calculée automatiquement : '+Number(w.max_coorganizers||0)+' co-gestionnaire(s).</div></div>'+
        '<label class="player row" style="justify-content:flex-start"><input data-sa-public type="checkbox" style="width:auto" '+(w.public_enabled?'checked':'')+'><span><b>Espace actif</b></span></label>'+
      '</div>'+
      '<div class="sa-settings-block">'+
        '<div class="sa-block-title"><div><b>🧩 Modules & dépendances</b><span>Les options sont automatiquement coupées lorsqu’aucun module compétition n’est actif.</span></div></div>'+
        '<div class="sa-module-grid">'+
          '<label class="sa-module-toggle"><input data-sa-tournament type="checkbox" '+(w.tournaments_enabled?'checked':'')+'><span><b>🏆 Tournoi</b><small>Module compétition principal</small></span></label>'+
          '<label class="sa-module-toggle"><input data-sa-league type="checkbox" '+(w.league_enabled?'checked':'')+'><span><b>🏁 Ligue</b><small>Module compétition récurrent</small></span></label>'+
          '<label class="sa-module-toggle dependent"><input data-sa-rankings type="checkbox" '+(w.rankings_enabled?'checked':'')+'><span><b>⚽ Buteurs / passeurs</b><small>Requiert Tournoi ou Ligue</small></span></label>'+
        '</div>'+
        '<div class="sa-linked-options">'+
          '<div class="sa-linked-option top"><span>⭐</span><div><b>Top Player & notes de match</b><small>Inclus avec STANDARD et PRO. Requiert un module compétition actif.</small></div><strong data-sa-top-status>'+(w.top_player_enabled?'ACTIF':'INACTIF')+'</strong></div>'+
          '<div class="sa-linked-option third"><span>🍻</span><div><b>3e mi-temps</b><small>Incluse avec PRO. Requiert un module compétition actif.</small></div><strong data-sa-third-status>'+(w.third_half_enabled?'ACTIF':'INACTIF')+'</strong></div>'+
          '<div class="sa-linked-option review"><span>🗳️</span><div><b>Validation collaborative des équipes</b><small>Incluse avec STANDARD/PRO. Les co-gestionnaires présents peuvent valider ou demander un nouveau tirage pendant 1 h.</small></div><strong>'+(w.team_review_enabled?'ACTIF':'INACTIF')+'</strong></div>'+
        '</div>'+
      '</div>'+
      '<div class="sa-commercial-block">'+
        '<div class="sa-block-title"><div><b>💎 Offre commerciale</b><span>Le choix de l’offre pilote automatiquement les modules premium.</span></div><span class="sa-plan-chip '+esc(String(w.subscription_plan||'free'))+'">'+esc(String(w.subscription_plan||'free').toUpperCase())+'</span></div>'+
        '<div class="grid g2" style="margin-top:12px"><label><span class="muted">Offre</span><select data-sa-plan><option value="free" '+((w.subscription_plan||'free')==='free'?'selected':'')+'>FREE — Gestion essentielle</option><option value="standard" '+(w.subscription_plan==='standard'?'selected':'')+'>STANDARD — Top Player inclus</option><option value="pro" '+(w.subscription_plan==='pro'?'selected':'')+'>PRO — Top Player + 3e mi-temps</option></select></label><label class="sa-special-toggle"><input data-sa-special-access type="checkbox" '+(w.special_access_enabled?'checked':'')+'><span><b>🎁 Accès spécial</b><small>Débloque les options premium pour démo / ambassadeur.</small></span></label></div><label class="sa-special-toggle team-review-gift"><input data-sa-team-review-gift type="checkbox" '+(w.team_review_gifted?'checked':'')+'><span><b>🗳️ Offrir validation du tirage</b><small>Active uniquement cette option même sans abonnement payant.</small></span></label>'+
        '<div class="sa-offer-map"><span>FREE <b>Base</b></span><span>STANDARD <b>+ Top Player</b></span><span>PRO <b>+ Top Player + 3e mi-temps</b></span></div>'+
        (w.upgrade_requested_at?'<div class="sa-upgrade-alert"><b>🔔 Demande d’upgrade reçue</b><span>'+new Date(w.upgrade_requested_at).toLocaleString('fr-FR')+'</span></div>':'')+
      '</div>'+

      '<div class="player" style="margin-top:14px;background:#fffaf0;border:1px solid #f2d79a">'+
        '<b>🔄 Transférer la gestion à un autre administrateur</b>'+
        '<div class="muted" style="margin:5px 0 10px">Le nouveau compte doit déjà exister. Après validation, il devient immédiatement administrateur principal de cet espace.</div>'+
        '<div class="grid g2"><input data-sa-transfer-email type="email" placeholder="Email du nouvel administrateur"><input data-sa-transfer-phone type="tel" inputmode="tel" placeholder="Téléphone du nouvel administrateur"></div>'+
        '<div class="grid g2" style="margin-top:8px"><input data-sa-transfer-first placeholder="Prénom du nouvel administrateur"><input data-sa-transfer-last placeholder="Nom du nouvel administrateur"></div>'+
        '<label class="row" style="justify-content:flex-start;margin-top:10px"><input data-sa-keep-old type="checkbox" style="width:auto"><span>Conserver l’ancien administrateur comme co-organisateur</span></label>'+
        '<div class="muted" style="margin-top:5px">Sinon, son accès à cet espace sera désactivé. Son compte utilisateur n’est jamais supprimé.</div>'+
        '<button data-sa-transfer class="danger" style="margin-top:10px">Transférer l’administration</button>'+
      '</div>';

    refreshWorkspaceDependencyUI(d);
    const profileSave=d.querySelector('[data-sa-save-profile]');
    profileSave.onclick=async()=>{
      profileSave.disabled=true;
      const {error}=await sb.rpc('super_admin_update_admin_profile',{
        p_workspace_id:w.workspace_id,
        p_first_name:d.querySelector('[data-sa-first-name]').value.trim()||null,
        p_last_name:d.querySelector('[data-sa-last-name]').value.trim()||null,
        p_phone:d.querySelector('[data-sa-phone]').value.trim()||null
      });
      profileSave.disabled=false;
      if(error)return toast(error.message);
      toast('Nom et prénom de l’administrateur mis à jour ✅');
      await loadSuperAdminWorkspaces();
    };

    const actions=document.createElement('div');actions.className='row';actions.style.marginTop='12px';actions.style.flexWrap='wrap';

    const save=document.createElement('button');save.className='primary';save.textContent='💾 Enregistrer';
    save.onclick=async()=>{
      const max=Number(d.querySelector('[data-sa-max]').value)||0;
      const name=d.querySelector('[data-sa-name]').value.trim();
      if(!name)return toast('Le nom de l’espace est obligatoire.');
      save.disabled=true;
      let r=await sb.rpc('super_admin_rename_workspace',{p_workspace_id:w.workspace_id,p_name:name});
      if(!r.error)r=await sb.rpc('super_admin_update_admin_profile',{
        p_workspace_id:w.workspace_id,
        p_first_name:d.querySelector('[data-sa-first-name]').value.trim()||null,
        p_last_name:d.querySelector('[data-sa-last-name]').value.trim()||null,
        p_phone:d.querySelector('[data-sa-phone]').value.trim()||null
      });
      if(!r.error)r=await sb.rpc('super_admin_set_commercial_access_v2',{p_workspace_id:w.workspace_id,p_subscription_plan:d.querySelector('[data-sa-plan]').value,p_special_access_enabled:d.querySelector('[data-sa-special-access]').checked});
      if(!r.error)r=await sb.rpc('super_admin_set_workspace_options_v2',{
        p_workspace_id:w.workspace_id,
        p_max_coorganizers:Number(w.max_coorganizers||0),
        p_max_coorganizers_cap:Number(w.max_coorganizers_cap||1000),
        p_tournaments_enabled:d.querySelector('[data-sa-tournament]').checked,
        p_league_enabled:d.querySelector('[data-sa-league]').checked,
        p_rankings_enabled:d.querySelector('[data-sa-rankings]').checked,
        p_public_enabled:d.querySelector('[data-sa-public]').checked
      });
      if(!r.error)r=await sb.rpc('super_admin_set_team_review_gift',{p_workspace_id:w.workspace_id,p_enabled:!!d.querySelector('[data-sa-team-review-gift]')?.checked});
      if(!r.error)r=await sb.rpc('super_admin_grant_coorganizer_slots',{p_workspace_id:w.workspace_id,p_base_max_coorganizers:max});
      save.disabled=false;if(r.error)return toast(r.error.message);
      toast('Espace mis à jour ✅');await loadSuperAdminWorkspaces();
    };

    const copy=document.createElement('button');copy.textContent='📧 Copier email admin';
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(w.owner_email||'');toast('Email administrateur copié ✅')}catch(e){toast('Copie impossible')}};

    const toggle=document.createElement('button');toggle.textContent=w.public_enabled?'⏸ Suspendre':'▶ Réactiver';
    if(w.public_enabled)toggle.className='danger';
    toggle.onclick=async()=>{
      const verb=w.public_enabled?'suspendre':'réactiver';
      if(!confirm('Confirmer : '+verb+' l’espace « '+w.workspace_name+' » ?'))return;
      toggle.disabled=true;
      const {error}=await sb.rpc('super_admin_set_workspace_options_v2',{
        p_workspace_id:w.workspace_id,
        p_max_coorganizers:Number(w.max_coorganizers||0),
        p_max_coorganizers_cap:Number(w.max_coorganizers_cap||100),
        p_tournaments_enabled:!!w.tournaments_enabled,
        p_league_enabled:!!w.league_enabled,
        p_rankings_enabled:!!w.rankings_enabled,
        p_public_enabled:!w.public_enabled
      });
      toggle.disabled=false;if(error)return toast(error.message);
      toast(w.public_enabled?'Espace suspendu.':'Espace réactivé ✅');await loadSuperAdminWorkspaces();
    };

    const transferBtn=d.querySelector('[data-sa-transfer]');
    transferBtn.onclick=async()=>{
      const email=d.querySelector('[data-sa-transfer-email]').value.trim().toLowerCase();
      const first=d.querySelector('[data-sa-transfer-first]').value.trim();
      const last=d.querySelector('[data-sa-transfer-last]').value.trim();
      const phone=d.querySelector('[data-sa-transfer-phone]').value.trim();
      const keep=d.querySelector('[data-sa-keep-old]').checked;
      if(!email)return toast('Indique l’email du nouvel administrateur.');
      const display=[first,last].filter(Boolean).join(' ')||email;
      const msg='TRANSFERT D’ADMINISTRATION\n\nEspace : '+w.workspace_name+'\nAdministrateur actuel : '+(w.owner_email||'—')+'\nNouvel administrateur : '+display+' ('+email+')\n\n'+(keep?'L’ancien administrateur restera co-organisateur.':'L’accès de l’ancien administrateur à cet espace sera désactivé.')+'\n\nConfirmer le transfert ?';
      if(!confirm(msg))return;
      const typed=prompt('Pour sécuriser le transfert, saisis exactement TRANSFERER');
      if(typed!=='TRANSFERER')return toast('Transfert annulé.');
      transferBtn.disabled=true;
      const {error}=await sb.rpc('super_admin_transfer_workspace_admin',{
        p_workspace_id:w.workspace_id,
        p_new_owner_email:email,
        p_first_name:first||null,
        p_last_name:last||null,
        p_phone:phone||null,
        p_keep_previous_as_coorganizer:keep
      });
      transferBtn.disabled=false;
      if(error)return toast(error.message);
      toast('Administration transférée avec succès ✅');
      await loadSuperAdminWorkspaces();
    };

    const del=document.createElement('button');del.className='danger';del.textContent='🗑 Supprimer l’espace';
    del.onclick=async()=>{
      const ok=confirm('SUPPRESSION DÉFINITIVE\\n\\nSupprimer l’espace « '+w.workspace_name+' » et toutes ses données sportives ?\\n\\nLe compte de connexion de l’administrateur ne sera pas supprimé.');
      if(!ok)return;
      const typed=prompt('Pour confirmer, saisis exactement le nom de l’espace :\\n'+w.workspace_name);
      if(typed!==w.workspace_name)return toast('Suppression annulée : nom incorrect.');
      del.disabled=true;
      const {error}=await sb.rpc('super_admin_delete_workspace',{p_workspace_id:w.workspace_id});
      del.disabled=false;if(error)return toast(error.message);
      toast('Espace supprimé définitivement.');await loadSuperAdminWorkspaces();
    };

    actions.append(save,copy,toggle,del);d.appendChild(actions);ensureOwnerGroup(w).appendChild(d);
  });
}
async function initSuperAdmin(){
  const testId=new URLSearchParams(location.search).get('test_tournament');
  if(testId){
    const {data,error}=await sb.rpc('super_admin_manage_test_tournament',{p_tournament_id:testId,p_action:'open'});
    if(error||!data?.workspace_id){toast(error?.message||'Tournoi test indisponible.');return true;}
    S.testAdminContext=data;S.isSuperAdmin=false;return false;
  }
  const claim=await sb.rpc('claim_platform_super_admin');
  if(claim.error)console.warn('claim super admin',claim.error);
  const check=await sb.rpc('is_platform_super_admin');
  S.isSuperAdmin=!check.error&&check.data===true;
  if(!S.isSuperAdmin)return false;
  $('#superAdminPanel').classList.remove('hidden');
  $('#workspaceSetup').classList.add('hidden');
  document.querySelectorAll('.view,.tabs').forEach(el=>el.classList.add('hidden'));
  $('#workspaceName').textContent='Super administrateur de la plateforme';
  await loadSuperAdminWorkspaces();
  await loadSportsVenues();
  refreshSuperAdminCreateDependencies();
  mountSuperAdminWrappedAnalytics();
  return true;
}
document.addEventListener('input',e=>{
  if(e.target?.id==='saSearchWorkspace')renderSuperAdminWorkspaces();
  if(e.target?.id==='saSearchPlayer')renderSuperAdminPlayers();
});
document.addEventListener('change',e=>{if(e.target?.id==='saWorkspaceFilter')renderSuperAdminWorkspaces();});
document.addEventListener('click',async e=>{
  const rb=e.target?.closest?.('[data-resolve-identity]');if(rb){const label=rb.dataset.resolveIdentity==='existing_valid'?'garder le compte déjà lié':rb.dataset.resolveIdentity==='claimant_valid'?'attribuer le joueur au nouveau demandeur':'lever le blocage sans modifier la liaison';if(!confirm('Confirmer : '+label+' ?'))return;rb.disabled=true;const {error}=await sb.rpc('super_admin_resolve_identity_dispute',{p_claim_id:rb.dataset.claimId,p_resolution:rb.dataset.resolveIdentity});rb.disabled=false;if(error)return toast(error.message);toast('Conflit d’identité traité ✅');await loadSuperAdminWorkspaces();return;}
  if(!e.target?.matches?.('[data-sa-unlink-staff]'))return;
  const b=e.target;const playerName=b.dataset.playerName||'ce joueur';
  if(!confirm('Délier définitivement « '+playerName+' » de ce compte organisateur ? Ses statistiques resteront dans le groupe mais ne seront plus rattachées à cet ID SWÉ.'))return;
  b.disabled=true;
  const {error}=await sb.rpc('super_admin_unlink_staff_player',{p_workspace_id:b.dataset.workspaceId,p_user_id:b.dataset.userId,p_player_id:b.dataset.playerId});
  b.disabled=false;if(error)return toast(error.message);
  toast('Liaison supprimée par le Super Admin.');await loadSuperAdminWorkspaces();
});
function refreshSuperAdminCreateDependencies(){
  const competition=!!($('#saTournamentEnabled')?.checked||$('#saLeagueEnabled')?.checked);
  const rankings=$('#saRankingsEnabled');if(rankings){rankings.disabled=!competition;if(!competition)rankings.checked=false;}
  const plan=$('#saNewPlan')?.value||'free',preview=$('#saNewPlanPreview');
  if(preview){const map={free:['FREE','Top Player et 3e mi-temps non inclus.'],standard:['STANDARD','Top Player & notes de match inclus.'],pro:['PRO','Top Player, notes de match et 3e mi-temps inclus.']};const m=map[plan];preview.innerHTML='<b>'+m[0]+'</b><span>'+m[1]+(competition?'':' Active Tournoi ou Ligue pour utiliser les options liées.')+'</span>';}
}
function refreshWorkspaceDependencyUI(card){
  if(!card)return;
  const competition=!!(card.querySelector('[data-sa-tournament]')?.checked||card.querySelector('[data-sa-league]')?.checked);
  const rank=card.querySelector('[data-sa-rankings]');if(rank){rank.disabled=!competition;if(!competition)rank.checked=false;}
  const plan=card.querySelector('[data-sa-plan]')?.value||'free',special=!!card.querySelector('[data-sa-special-access]')?.checked;
  const topAllowed=competition&&(special||plan==='standard'||plan==='pro');
  const thirdAllowed=competition&&(special||plan==='pro');
  const top=card.querySelector('[data-sa-top-status]');if(top){top.textContent=topAllowed?'ACTIF':'INACTIF';top.classList.toggle('on',topAllowed);}
  const third=card.querySelector('[data-sa-third-status]');if(third){third.textContent=thirdAllowed?'ACTIF':'INACTIF';third.classList.toggle('on',thirdAllowed);}
}
document.addEventListener('change',async e=>{
  if(e.target?.id==='tourComplex')renderTournamentPitchChoices();
  if(e.target?.id==='leagueSessionComplex')renderLeaguePitchSelect();
  if(e.target?.id==='saSaveFooter'){const b=e.target;b.disabled=true;const q={p_enabled:$('#saFooterEnabled')?.checked!==false,p_company_name:$('#saFooterCompany')?.value.trim()||null,p_legal_text:$('#saFooterLegalText')?.value.trim()||null,p_contact_email:$('#saFooterEmail')?.value.trim()||null,p_legal_url:$('#saFooterLegalUrl')?.value.trim()||null,p_privacy_url:$('#saFooterPrivacyUrl')?.value.trim()||null,p_terms_url:$('#saFooterTermsUrl')?.value.trim()||null};const {error}=await sb.rpc('super_admin_save_footer',q);b.disabled=false;if(error)return toast(error.message);S.platformSettings={...S.platformSettings,footer_enabled:q.p_enabled,footer_company_name:q.p_company_name,footer_legal_text:q.p_legal_text,footer_contact_email:q.p_contact_email,footer_legal_url:q.p_legal_url,footer_privacy_url:q.p_privacy_url,footer_terms_url:q.p_terms_url};renderPlatformFooter();toast('Pied de page mis à jour ✅');return;}if(e.target?.id==='saPreviewFooter'){const b=$('#saFooterPreview');b.classList.toggle('hidden');b.innerHTML='<div class="readonly-note"><b>Structure conseillée :</b> raison sociale + contact + liens Mentions légales / Confidentialité / CGU-CGV. Garde le texte court et renvoie vers des pages dédiées.</div>';return;}if(e.target?.id==='saConsentGateEnabled'){const enabled=e.target.checked;const {error}=await sb.rpc('super_admin_set_consent_gate',{p_enabled:enabled});if(error){e.target.checked=!enabled;return toast(error.message)}S.platformSettings.consent_gate_enabled=enabled;const l=$('#saConsentGateLabel');if(l)l.textContent=enabled?'Visible / obligatoire':'Masqué';toast(enabled?'Consentement affiché aux joueurs ✅':'Consentement masqué pour les joueurs.');}
  if(['saTournamentEnabled','saLeagueEnabled','saNewPlan'].includes(e.target?.id))refreshSuperAdminCreateDependencies();
  if(e.target?.matches?.('[data-sa-tournament],[data-sa-league],[data-sa-plan],[data-sa-special-access]'))refreshWorkspaceDependencyUI(e.target.closest('.sa-workspace-card'));
});
document.addEventListener('change',e=>{if(e.target?.id==='saWorkspaceFilter')renderSuperAdminWorkspaces();});
document.addEventListener('click',async e=>{
  const saTab=e.target?.closest?.('[data-sa-tab]');
  if(saTab){
    const section=saTab.dataset.saTab;document.querySelectorAll('[data-sa-tab]').forEach(b=>b.classList.toggle('active',b===saTab));
    $('#saSpacesSection')?.classList.toggle('hidden',section!=='spaces');$('#saPlayersSection')?.classList.toggle('hidden',section!=='players');
    if(section==='players')renderSuperAdminPlayers();return;
  }
  const playerAccessBtn=e.target?.closest?.('[data-sa-player-account-access]');
  if(playerAccessBtn){const uid=playerAccessBtn.dataset.saPlayerAccountAccess,next=playerAccessBtn.dataset.next==='true';if(!uid)return;playerAccessBtn.disabled=true;const {error}=await sb.rpc('super_admin_set_player_account_access_v1',{p_user_id:uid,p_enabled:next});playerAccessBtn.disabled=false;if(error)return toast(error.message);toast(next?'Compte joueur autorisé ✅':'Accès au compte joueur fermé.');await loadSuperAdminWorkspaces();return;}
  const copyLinkBtn=e.target?.closest?.('[data-copy-signup-link]');
  if(copyLinkBtn){const r=(S.superSignupRequests||[]).find(x=>String(x.id)===String(copyLinkBtn.dataset.copySignupLink));if(r){await navigator.clipboard.writeText(playerActivationLink(r.activation_token));toast('Lien d’activation copié ✅');}return;}
  const copyMsgBtn=e.target?.closest?.('[data-copy-signup-message]');
  if(copyMsgBtn){const r=(S.superSignupRequests||[]).find(x=>String(x.id)===String(copyMsgBtn.dataset.copySignupMessage));if(r){await navigator.clipboard.writeText(signupInviteMessage(r));toast('Message copié ✅');}return;}
  const regenBtn=e.target?.closest?.('[data-regenerate-signup]');
  if(regenBtn){if(!confirm('Créer un nouveau lien ? L’ancien ne fonctionnera plus.'))return;regenBtn.disabled=true;const {error}=await sb.rpc('super_admin_regenerate_player_signup_link',{p_request_id:regenBtn.dataset.regenerateSignup});regenBtn.disabled=false;if(error)return toast(error.message);await loadSuperAdminWorkspaces();toast('Nouveau lien généré ✅');return;}
  if(e.target?.dataset?.saApproveCoorgRequest){
    const b=e.target;b.disabled=true;
    const {error}=await sb.rpc('super_admin_resolve_coorganizer_quota_request',{p_request_id:b.dataset.saApproveCoorgRequest,p_approve:true});
    b.disabled=false;if(error)return toast(error.message);
    toast('Demande acceptée ✅');await loadSuperAdminWorkspaces();return;
  }
  if(e.target?.dataset?.saRejectCoorgRequest){
    const b=e.target;b.disabled=true;
    const {error}=await sb.rpc('super_admin_resolve_coorganizer_quota_request',{p_request_id:b.dataset.saRejectCoorgRequest,p_approve:false});
    b.disabled=false;if(error)return toast(error.message);
    toast('Demande refusée.');await loadSuperAdminWorkspaces();return;
  }
  if(e.target?.id==='saRefresh')await loadSuperAdminWorkspaces();
  if(e.target?.id==='saRefreshVenues')await loadSportsVenues();
  if(e.target?.id==='saAddComplex'){
    const name=$('#saNewComplexName').value.trim(),city=$('#saNewComplexCity').value.trim();
    if(!name)return toast('Indique le nom du complexe.');
    const {error}=await sb.rpc('super_admin_manage_sports_complex',{p_action:'create',p_name:name,p_city:city||null,p_active:true});
    if(error)return toast(error.message);
    $('#saNewComplexName').value='';$('#saNewComplexCity').value='';
    await loadSportsVenues();toast('Complexe ajouté ✅');
  }
  if(e.target?.id==='saCreateWorkspace'){
    const name=$('#saWorkspaceName').value.trim(),email=$('#saOwnerEmail').value.trim().toLowerCase();
    if(!name||!email)return toast('Indique le nom de l’espace et l’e-mail de son administrateur.');
    const first=$('#saOwnerFirstName').value.trim(),last=$('#saOwnerLastName').value.trim(),phone=$('#saOwnerPhone').value.trim();
    const b=e.target;b.disabled=true;
    const created=await sb.rpc('super_admin_create_workspace_for_admin',{
      p_name:name,p_owner_email:email,
      p_max_coorganizers:Math.max(0,Math.min(100,Number($('#saMaxCoorg').value)||0)),
      p_tournaments_enabled:$('#saTournamentEnabled').checked,
      p_league_enabled:$('#saLeagueEnabled').checked,
      p_rankings_enabled:$('#saRankingsEnabled').checked
    });
    if(created.error){b.disabled=false;return toast(created.error.message)}
    const profile=await sb.rpc('super_admin_update_admin_profile',{
      p_workspace_id:created.data,p_first_name:first||null,p_last_name:last||null,p_phone:phone||null
    });
    if(profile.error){b.disabled=false;return toast('Espace créé, mais fiche administrateur à compléter : '+profile.error.message)}
    const plan=$('#saNewPlan')?.value||'free';
    let commercial=await sb.rpc('super_admin_set_commercial_access_v2',{p_workspace_id:created.data,p_subscription_plan:plan,p_special_access_enabled:false});
    const gifted=Math.max(0,Math.min(1000,Number($('#saMaxCoorg').value)||0));
    if(!commercial.error)commercial=await sb.rpc('super_admin_set_workspace_options_v2',{p_workspace_id:created.data,p_max_coorganizers:gifted,p_max_coorganizers_cap:1000,p_tournaments_enabled:$('#saTournamentEnabled').checked,p_league_enabled:$('#saLeagueEnabled').checked,p_rankings_enabled:$('#saRankingsEnabled').checked,p_public_enabled:true});
    if(!commercial.error)commercial=await sb.rpc('super_admin_grant_coorganizer_slots',{p_workspace_id:created.data,p_base_max_coorganizers:gifted});
    b.disabled=false;if(commercial.error)return toast('Espace créé, mais configuration commerciale à vérifier : '+commercial.error.message);
    $('#saWorkspaceName').value='';$('#saOwnerEmail').value='';$('#saOwnerFirstName').value='';$('#saOwnerLastName').value='';$('#saOwnerPhone').value='';
    toast('Espace administrateur créé ✅');await loadSuperAdminWorkspaces();
  }
});


async function loadThirdHalfFunds(){
  if(!S.workspace||!isAdmin()||!S.workspaceFeatures.third_half_enabled){S.thirdHalfFunds=[];S.thirdHalfPackages=[];renderThirdHalfFunds();return;}
  const {data,error}=await sb.rpc('get_admin_third_half_setup_v2',{p_workspace_id:S.workspace.id});
  if(error){toast(error.message);S.thirdHalfFunds=[];S.thirdHalfPackages=[];}
  else{S.thirdHalfFunds=Array.isArray(data?.tournaments)?data.tournaments:[];S.thirdHalfPackages=Array.isArray(data?.packages)?data.packages:[];}
  renderThirdHalfFunds();
}
function renderThirdHalfFunds(){
  const box=$('#coolerFundsList');if(!box)return;
  const rows=S.thirdHalfFunds||[];
  if(!rows.length){box.innerHTML='<div class="muted">Aucun Swé actif à administrer pour la glacière.</div>';return;}
  box.innerHTML=rows.map(r=>{
    const target=Number(r.target_amount_cents||0),collected=Number(r.collected_amount_cents||0),pct=target?Math.min(100,Math.round(collected/target*100)):0;
    const people=Array.isArray(r.eligible_responsibles)?r.eligible_responsibles:[];
    const responsibleOptions='<option value="">À désigner après une inscription…</option>'+people.map(p=>'<option value="'+esc(p.player_id)+'" '+(String(p.player_id)===String(r.responsible_player_id||'')?'selected':'')+'>'+esc(p.name)+(p.account_linked?' • compte SWÉ lié':' • compte à relier')+'</option>').join('');
    const packages=(S.thirdHalfPackages||[]).filter(p=>String(p.complex_id)===String(r.complex_id||''));
    const selected=new Set((r.selected_package_ids||[]).map(String));
    const packageHtml=packages.length?'<div class="cooler-package-grid">'+packages.map(p=>'<label class="cooler-package"><input type="checkbox" data-cooler-package="'+esc(p.id)+'" '+(selected.has(String(p.id))?'checked':'')+'><span><b>'+esc(p.name)+'</b><small>'+esc(p.description||'Pack partenaire')+' • '+euroCents(p.public_price_cents)+'</small></span></label>').join('')+'</div>':'<div class="muted">Aucun pack SWÉ actif pour ce complexe.</div>';
    return '<div class="cooler-fund" data-cooler-row="'+esc(r.tournament_id)+'"><div class="cooler-fund-head"><div><b>'+esc(r.tournament_name||'Swé')+'</b><div class="muted">📅 '+esc(r.tournament_date||'')+(r.complex_name?' • '+esc(r.complex_name):'')+'</div></div><span class="cooler-status '+esc(r.status||'draft')+'">'+esc(String(r.status||'draft').toUpperCase())+'</span></div><div class="cooler-progress"><span style="width:'+pct+'%"></span></div><div class="muted small" style="margin-top:5px">Collecté : <b>'+euroCents(collected)+'</b>'+(target?' / objectif '+euroCents(target):' • aucun objectif défini')+'</div><div class="cooler-owner-panel"><label><span class="muted">🧊 Responsable de la glacière</span><select data-cooler-responsible>'+responsibleOptions+'</select></label><div class="muted">Seul le compte SWÉ lié à ce joueur pourra enregistrer son lien personnel depuis la page d’inscription.</div></div><div class="grid g2"><label><span class="muted">Statut</span><select data-cooler-status><option value="draft" '+(r.status==='draft'?'selected':'')+'>Brouillon</option><option value="open" '+(r.status==='open'?'selected':'')+'>Ouverte</option><option value="paused" '+(r.status==='paused'?'selected':'')+'>En pause</option><option value="closed" '+(r.status==='closed'?'selected':'')+'>Clôturée</option></select></label><label><span class="muted">Solution de paiement</span><select data-cooler-provider><option value="">Le responsable la renseignera</option>'+['Revolut','PayPal','Sumeria','Lydia','Autre'].map(x=>'<option '+(r.provider===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label><span class="muted">Lien du responsable</span><input data-cooler-link type="url" maxlength="500" placeholder="https://..." value="'+esc(r.payment_link||'')+'"></label><label><span class="muted">Montant fixe par personne (€)</span><input data-cooler-suggested type="number" min="0" max="5" step="0.50" value="'+(Number(r.suggested_amount_cents||0)/100)+'"><small>Maximum autorisé : 5 €.</small></label><label><span class="muted">Objectif (€)</span><input data-cooler-target type="number" min="0" step="0.50" value="'+(target/100)+'"></label><label><span class="muted">Montant collecté (€)</span><input data-cooler-collected type="number" min="0" step="0.50" value="'+(collected/100)+'"></label></div><div class="cooler-pack-panel"><b>🥤 Packs partenaires proposés pendant l’inscription</b>'+packageHtml+'</div><label style="margin-top:10px"><span class="muted">Note admin</span><textarea data-cooler-notes rows="2" placeholder="Ex. boissons, glace, repas...">'+esc(r.notes||'')+'</textarea></label><label class="player row" style="justify-content:flex-start;margin-top:10px"><input data-cooler-share type="checkbox" style="width:auto" '+(r.share_enabled?'checked':'')+'><span><b>Partager le lien aux inscrits</b><div class="muted">Le lien apparaît uniquement lorsque le responsable l’a configuré.</div></span></label>'+(r.payment_link?'<div class="cooler-link-preview" style="margin-top:7px">🔗 '+esc(r.payment_link)+'</div>':'')+'<div class="row" style="margin-top:10px"><button class="primary" data-save-cooler>💾 Enregistrer</button>'+(r.payment_link?'<button data-copy-cooler-link>Copier le lien</button>':'')+'</div></div>';
  }).join('');
}
document.addEventListener('change',e=>{if(e.target?.id==='saWorkspaceFilter')renderSuperAdminWorkspaces();});
document.addEventListener('click',async e=>{
  if(e.target?.id==='refreshCoolerFunds'){await loadThirdHalfFunds();return;}
  const row=e.target?.closest?.('[data-cooler-row]');if(!row)return;
  if(e.target?.matches?.('[data-copy-cooler-link]')){const link=row.querySelector('[data-cooler-link]')?.value.trim();if(!link)return;try{await navigator.clipboard.writeText(link);toast('Lien de cagnotte copié ✅')}catch(_e){toast('Copie impossible')}return;}
  if(e.target?.matches?.('[data-save-cooler]')){
    const b=e.target;b.disabled=true;const cents=x=>Math.round(Math.max(0,Number(x?.value||0))*100);
    const amount=cents(row.querySelector('[data-cooler-suggested]'));if(amount>500){b.disabled=false;return toast('La participation glacière est limitée à 5 €.');}
    const packages=[...row.querySelectorAll('[data-cooler-package]:checked')].map(x=>x.dataset.coolerPackage);
    const {error}=await sb.rpc('admin_save_third_half_setup_v2',{p_tournament_id:row.dataset.coolerRow,p_status:row.querySelector('[data-cooler-status]').value,p_provider:row.querySelector('[data-cooler-provider]').value||null,p_payment_link:row.querySelector('[data-cooler-link]').value.trim()||null,p_target_amount_cents:cents(row.querySelector('[data-cooler-target]')),p_collected_amount_cents:cents(row.querySelector('[data-cooler-collected]')),p_suggested_amount_cents:amount,p_notes:row.querySelector('[data-cooler-notes]').value.trim()||null,p_share_enabled:row.querySelector('[data-cooler-share]').checked,p_selected_package_ids:packages,p_responsible_player_id:row.querySelector('[data-cooler-responsible]').value||null});
    b.disabled=false;if(error)return toast(error.message);toast('Glacière intégrée à l’inscription ✅');await loadThirdHalfFunds();return;
  }
});
async function loadMyPlayerDashboard(){
  if(!S.session){S.playerDashboard=null;return null;}
  if(!S.playerAccountAccess){
    S.playerDashboard=null;
    const create=$('#myPlayerCreateCard'),dash=$('#myPlayerDashboard'),view=$('#view-myplayer');
    create?.classList.add('hidden');dash?.classList.add('hidden');
    let gate=$('#playerAccountAccessGate4469');
    if(view&&!gate){gate=document.createElement('div');gate.id='playerAccountAccessGate4469';gate.className='card';gate.innerHTML='<h2 class="sectiontitle">Compte joueur SWÉ en préparation</h2><p class="muted">Cet espace est actuellement réservé aux comptes de test autorisés.</p>';view.prepend(gate);}
    return null;
  }
  $('#playerAccountAccessGate4469')?.remove();
  const {data,error}=await sb.rpc('get_my_global_player_dashboard_v2');
  if(error){console.warn('global player dashboard',error);S.playerDashboard=null;return null;}
  S.playerDashboard=data||null;
  renderMyPlayerHub();
  return S.playerDashboard;
}
function renderSweIdentitySource(){
  const box=$('#mySweHistoryResult');if(!box)return;const s=S.sweIdentitySource;if(!s){box.innerHTML='';return;}const rows=Array.isArray(s.players)?s.players:[];
  box.innerHTML='<div class="swe-history-result"><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><div><b>'+esc(s.name||'Swé')+'</b><div class="muted">'+esc(s.workspace_name||'')+(s.date?' • '+esc(s.date):'')+' • ID '+esc(s.code||'')+'</div></div><span class="guest-badge">'+(s.source_type==='league'?'LIGUE':'TOURNOI')+'</span></div><div class="muted small" style="margin-top:8px">Sélectionne uniquement ton propre nom. Les informations privées des autres joueurs ne sont pas affichées.</div><div class="swe-history-players">'+rows.map(p=>'<div class="player"><div><b>'+esc(p.name)+'</b><div class="muted small">'+(p.linked_to_me?'Déjà lié à ton compte':(p.already_linked?'Identité déjà revendiquée':'Disponible pour liaison'))+'</div></div>'+(p.linked_to_me?'<span class="linked-ok">✓ LIÉ</span>':'<button '+(p.already_linked?'title="Une demande déclenchera une vérification d’identité"':'')+' data-claim-history-player="'+esc(p.player_id)+'">C’est moi</button>')+'</div>').join('')+'</div></div>';
}

function playerPaymentButton(o){
  if(!o?.player_id||!o?.public_token)return '';
  return '<button class="primary" data-player-pay="1" data-player-id="'+esc(o.player_id)+'" data-public-token="'+esc(o.public_token)+'" data-tournament-id="'+esc(o.tournament_id)+'">💳 Payer et confirmer</button>';
}
function renderMyPlayerHub(){
  const create=$('#myPlayerCreateCard'),dash=$('#myPlayerDashboard'),identity=$('#myPlayerIdentity');
  if(!create||!dash)return;const d=S.playerDashboard;
  create.classList.toggle('hidden',!!d?.profile);dash.classList.toggle('hidden',!d?.profile);
  if(!d?.profile){if(identity){identity.classList.add('hidden');identity.innerHTML='';}return;}

  const p=d.profile,st=d.stats||{};
  window.SWEEmailProfileLinks150?.mount($('#myEmailProfileLinks150'),{client:sb,identityKey:S.session?.user?.id,onLinked:()=>loadMyPlayerDashboard()});
  if(identity){identity.classList.remove('hidden');identity.innerHTML='<span class="player-id-badge">'+esc(p.public_player_id)+'</span><span class="muted">ID joueur permanent</span>';}
  if($('#myPlayerPublicId'))$('#myPlayerPublicId').textContent=p.public_player_id;
  if($('#myPlayerName')&&document.activeElement!==$('#myPlayerName'))$('#myPlayerName').value=p.display_name||'';
  if($('#myPlayerArea')&&document.activeElement!==$('#myPlayerArea'))$('#myPlayerArea').value=p.home_area||'';
  if($('#myPlayerPublic'))$('#myPlayerPublic').checked=!!p.is_public;
  if($('#myPlayerDiscoverable')){$('#myPlayerDiscoverable').checked=!!p.discoverable;$('#myPlayerDiscoverable').disabled=!p.is_public;}
  if($('#myPlayerNotify')){$('#myPlayerNotify').checked=!!p.notify_upcoming_swes;$('#myPlayerNotify').disabled=false;}
  const rating=st.rating==null?'—':(Number(st.rating)*2).toFixed(1)+'/10';
  if($('#myPlayerStats'))$('#myPlayerStats').innerHTML=[['🏟️','Groupes',st.groups||0],['🎮','Swés joués',st.tournaments||0],['⚽','Matchs',st.matches||0],['✅','Victoires',st.wins||0],['🏆','Trophées',st.trophies||0],['🥅','Buts',st.goals||0],['🎯','Passes',st.assists||0],['⭐','Note',rating]].map(x=>'<div><span>'+x[0]+'</span><small>'+x[1]+'</small><b>'+x[2]+'</b></div>').join('');
  const groups=Array.isArray(d.groups)?d.groups:[];
  if($('#myPlayerGroups')){
    let groupHtml=groups.length?groups.map(g=>'<div class="player"><b>'+esc(g.workspace_name)+'</b><div class="muted">Profil local : '+esc(g.player_name)+(g.is_group_member?' • membre':' • invité')+'</div></div>').join(''):'<div class="muted">Aucun profil de groupe relié pour le moment.</div>';
    if(S.workspace&&(isAdmin()||isCoorg())){
      const linkedPlayer=(S.players||[]).find(x=>String(x.id)===String(S.myLinkedPlayerId||''));
      if(linkedPlayer){
        groupHtml='<div class="player swe-self-link-ok"><div><b>🪪 '+esc(S.workspace.name||'Groupe actuel')+'</b><div class="muted">Ton compte organisateur est lié au membre <b>'+esc(linkedPlayer.name)+'</b>. Ses tournois, stats et notes utilisent maintenant le même ID SWÉ <b>'+esc(p.public_player_id)+'</b>. <b>Cette liaison est verrouillée</b> ; seul le Super Admin peut la supprimer.</div></div><span class="guest-badge">LIÉ</span></div>'+groupHtml;
      }else{
        const candidates=(S.players||[]).filter(x=>x.active!==false&&x.is_group_member!==false);
        groupHtml='<div class="player swe-self-link-card"><div style="flex:1"><b>🔗 Relier mon compte organisateur à mon membre joueur</b><div class="muted">Choisis ton nom dans ce groupe. Ton ID SWÉ '+esc(p.public_player_id)+' suivra alors automatiquement tes inscriptions aux tournois en cours et futurs.</div><div class="row" style="margin-top:8px;gap:8px"><select id="myPlayerSelfMember" style="flex:1"><option value="">Choisir mon profil membre…</option>'+candidates.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('')+'</select><button id="myPlayerSelfLink" class="primary">C’est moi</button></div></div></div>'+groupHtml;
      }
    }
    $('#myPlayerGroups').innerHTML=groupHtml;
  }
  const invites=Array.isArray(d.invites)?d.invites:[];
  if($('#myPlayerInvites'))$('#myPlayerInvites').innerHTML=invites.length?invites.map(i=>'<div class="player"><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><div><b>'+esc(i.workspace_name)+' • '+esc(i.tournament_name||'Swé')+'</b><div class="muted">'+esc(i.tournament_date||'')+(i.start_time?' • '+esc(String(i.start_time).slice(0,5)):'')+(i.venue?' • '+esc(i.venue):'')+'</div>'+(i.message?'<div class="small" style="margin-top:5px">'+esc(i.message)+'</div>':'')+'</div><span class="guest-badge">'+esc(String(i.status||'pending').toUpperCase())+'</span></div>'+(i.status==='pending'?'<div class="row" style="margin-top:8px"><button class="primary" data-player-invite-accept="'+i.id+'">✅ Accepter</button><button data-player-invite-decline="'+i.id+'">Refuser</button></div>':'')+'</div>').join(''):'<div class="muted">Aucune invitation.</div>';
  const mySwes=Array.isArray(d.my_swes)?d.my_swes:[];
  if($('#myPlayerMySwes'))$('#myPlayerMySwes').innerHTML=mySwes.length?mySwes.map(o=>'<div class="player"><div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><div><b>'+esc(o.workspace_name)+' • '+esc(o.tournament_name||'Swé')+'</b><div class="muted">📅 '+esc(o.tournament_date||'')+(o.start_time?' • '+esc(String(o.start_time).slice(0,5)):'')+' • 📍 '+esc(o.venue||'Lieu à confirmer')+'</div></div><span class="guest-badge">'+esc(String(o.registration_status||'confirmé').replace('_',' ').toUpperCase())+'</span></div>'+(o.registration_status==='payment_pending'?'<div class="row" style="margin-top:9px">'+playerPaymentButton(o)+'</div>':'')+(Number(o.third_half_pledge_cents||0)>0?'<div class="muted" style="margin-top:6px">🧊 Contribution 3e mi-temps annoncée : '+euroCents(o.third_half_pledge_cents)+'</div>':'')+'</div>').join(''):'<div class="muted">Aucun Swé à venir.</div>';
  const reqs=Array.isArray(d.requests)?d.requests:[];
  if($('#myPlayerRequests'))$('#myPlayerRequests').innerHTML=reqs.length?reqs.map(r=>'<div class="player"><div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><div><b>'+esc(r.workspace_name)+' • '+esc(r.tournament_name||'Swé')+'</b><div class="muted">'+esc(r.tournament_date||'')+(r.start_time?' • '+esc(String(r.start_time).slice(0,5)):'')+'</div></div><span class="guest-badge">'+(r.status==='pending'?'EN ATTENTE':r.status==='accepted'?'ACCEPTÉE':'REFUSÉE')+'</span></div>'+(r.message?'<div class="small" style="margin-top:6px">'+esc(r.message)+'</div>':'')+(r.registration_status==='payment_pending'?'<div class="row" style="margin-top:9px">'+playerPaymentButton(r)+'</div>':'')+'</div>').join(''):'<div class="muted">Aucune demande envoyée.</div>';
  const focusSwe=new URLSearchParams(location.search).get('joinSwe');const opp=(Array.isArray(d.upcoming_swes)?[...d.upcoming_swes]:[]).sort((a,b)=>String(a.tournament_id)===String(focusSwe)?-1:String(b.tournament_id)===String(focusSwe)?1:0);
  if($('#myPlayerOpportunities'))$('#myPlayerOpportunities').innerHTML=opp.length?opp.map(o=>{const mode=o.discovery_mode==='public'?'PUBLIC • INSCRIPTION DIRECTE':'SUR DEMANDE';const fee=Number(o.entry_fee_cents||0);const payment=o.external_payment_required?'<div class="player-opportunity-price">💳 Paiement en ligne requis • confirmation automatique</div>':'<div class="player-opportunity-price free">✓ Aucun paiement en ligne imposé au joueur externe</div>';const third=o.third_half_enabled?'<label class="player-pledge"><span>🧊 3e mi-temps • 5 € max</span><input type="number" min="0" max="5" step="0.50" data-pledge-for="'+o.tournament_id+'" placeholder="Contribution €" value="'+(Math.min(500,Number(o.cooler_suggested_cents||0))/100||'')+'"></label>':'';return '<div class="player player-opportunity"><span class="guest-badge">'+esc(mode)+'</span><h3>'+esc(o.workspace_name)+' • '+esc(o.tournament_name||'Swé')+'</h3><div class="muted">📅 '+esc(o.tournament_date||'')+(o.start_time?' • '+esc(String(o.start_time).slice(0,5)):'')+'</div><div class="muted">📍 '+esc(o.venue||'Lieu à confirmer')+' • '+Number(o.remaining_places||0)+' place(s) restante(s)</div>'+payment+third+(o.discovery_mode==='public'?'<button class="primary" data-player-direct-join="'+o.tournament_id+'" style="margin-top:10px">⚡ Je participe</button>':'<textarea data-request-message-for="'+o.tournament_id+'" rows="2" placeholder="Message à l’organisateur (facultatif)" style="margin-top:10px"></textarea><button class="primary" data-player-request-join="'+o.tournament_id+'" style="margin-top:8px">🙋 Demander à participer</button>')+'</div>'}).join(''):'<div class="muted">Aucun nouveau Swé à afficher pour le moment.</div>';
}
function renderPlayerDirectoryCard(){
  const card=$('#playerDirectoryCard');if(!card)return;
  card.classList.toggle('hidden',!isAdmin());
  if(!isAdmin())return;
  const sel=$('#playerDirectoryTournament');if(sel){const keep=sel.value;const tours=(S.tournaments||[]).filter(t=>t.status!=='finished');sel.innerHTML='<option value="">Choisir le Swé à compléter…</option>'+tours.map(t=>'<option value="'+t.id+'">'+esc(t.name||t.tournament_date)+' • '+esc(t.tournament_date)+'</option>').join('');if([...sel.options].some(o=>o.value===keep))sel.value=keep;}
  const box=$('#playerDirectoryResults');if(!box)return;
  const rows=S.playerDirectory||[];
  if(!rows.length){box.innerHTML='<div class="muted">Lance une recherche pour consulter les joueurs publics disponibles.</div>';return;}
  box.innerHTML=rows.map(r=>'<div class="player directory-player"><div style="flex:1"><div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap"><b>'+esc(r.display_name)+'</b><span class="player-id-mini">'+esc(r.public_player_id)+'</span></div><div class="muted">'+esc(r.home_area||'Zone non renseignée')+' • '+Number(r.groups_count||0)+' groupe(s) • '+Number(r.tournaments_count||0)+' Swé(s)</div><div class="small" style="margin-top:4px">⚽ '+Number(r.matches_count||0)+' matchs • 🥅 '+Number(r.goals_count||0)+' buts • 🎯 '+Number(r.assists_count||0)+' passes'+(r.rating!=null?' • ⭐ '+(Number(r.rating)*2).toFixed(1)+'/10':'')+'</div></div><button class="primary" data-directory-invite="'+r.global_player_id+'">Inviter au Swé</button></div>').join('');
}

function renderAdminPlayerRequests(){
  const card=$('#playerParticipationRequestsCard'),box=$('#playerParticipationRequests');if(!card||!box)return;card.classList.toggle('hidden',!isAdmin());if(!isAdmin())return;
  const rows=S.playerRequests||[];if(!rows.length){box.innerHTML='<div class="muted">Aucune demande de participation pour le moment.</div>';return;}
  box.innerHTML=rows.map(r=>'<div class="player request-row"><div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><div><div class="row" style="justify-content:flex-start;gap:7px;flex-wrap:wrap"><b>'+esc(r.display_name)+'</b><span class="player-id-mini">'+esc(r.public_player_id)+'</span></div><div class="muted">'+esc(r.home_area||'Zone non renseignée')+' • '+esc(r.tournament_name||'Swé')+' • '+esc(r.tournament_date||'')+'</div></div><span class="guest-badge">'+(r.status==='pending'?'EN ATTENTE':r.status==='accepted'?'ACCEPTÉE':'REFUSÉE')+'</span></div>'+(r.message?'<div class="small" style="margin-top:7px">💬 '+esc(r.message)+'</div>':'')+(Number(r.third_half_pledge_cents||0)>0?'<div class="small" style="margin-top:5px">🧊 Contribution annoncée : '+euroCents(r.third_half_pledge_cents)+'</div>':'')+(r.external_payment_required?'<div class="small" style="margin-top:5px">💳 Paiement exigé : '+euroCents(r.entry_fee_cents)+(r.payment_ready?' • prêt':' • configuration requise')+'</div>':'')+(r.status==='pending'?'<div class="row" style="margin-top:9px"><button class="primary" data-request-accept="'+r.request_id+'">✅ Accepter</button><button data-request-decline="'+r.request_id+'">Refuser</button></div>':'')+'</div>').join('');
}
function renderWorkspaceSwitcher(){
  const sel=$('#workspaceSwitcher');if(!sel)return;
  const rows=S.memberships||[];
  sel.classList.toggle('hidden',rows.length<2);
  if(rows.length<2){sel.innerHTML='';return;}
  const admins=rows.filter(r=>r.role==='admin');
  const coorgs=rows.filter(r=>r.role!=='admin');
  let html='';
  if(admins.length)html+='<optgroup label="👑 Mes groupes — administrateur">'+admins.map(r=>'<option value="'+esc(r.workspace_id)+'"'+(String(r.workspace_id)===String(S.workspace?.id)?' selected':'')+'>👑 '+esc(r.workspaces?.name||'Espace SWÉ')+' — Administrateur</option>').join('')+'</optgroup>';
  if(coorgs.length)html+='<optgroup label="🛠️ Groupes que je co-gère">'+coorgs.map(r=>'<option value="'+esc(r.workspace_id)+'"'+(String(r.workspace_id)===String(S.workspace?.id)?' selected':'')+'>🛠️ '+esc(r.workspaces?.name||'Espace SWÉ')+' — Co-gestionnaire</option>').join('')+'</optgroup>';
  sel.innerHTML=html;
  sel.title='Chaque groupe conserve ses propres joueurs, compétitions, droits et réglages.';
}
function renderOrganizerAccessBanner(){
  const box=$('#organizerAccessBanner');if(!box)return;
  const a=S.organizerAccess;
  if(!S.workspace||!a){box.classList.add('hidden');box.innerHTML='';return;}
  if(a.trial_active){
    box.classList.remove('hidden','expired');
    box.innerHTML='<div><b>🎁 Essai organisateur • '+Number(a.days_remaining||0)+' jour'+(Number(a.days_remaining||0)>1?'s':'')+' restant'+(Number(a.days_remaining||0)>1?'s':'')+'</b><span>Toutes les options sont débloquées pendant 60 jours. Ensuite, choisis un abonnement pour continuer à organiser.</span></div><button type="button" data-go="home">Débloquer toute la puissance SWÉ →</button>';
    return;
  }
  if(a.requires_subscription){
    box.classList.remove('hidden');box.classList.add('expired');
    box.innerHTML='<div><b>⏳ Ton essai organisateur est terminé</b><span>Tes données sont conservées en lecture seule. Choisis une formule SWÉ pour reprendre l’organisation.</span></div><button type="button" id="trialChoosePlan" class="primary">Voir les formules SWÉ</button>';
    return;
  }
  box.classList.add('hidden');box.innerHTML='';
}
async function loadOnboardingStatus(){
  const r=await sb.rpc('get_my_onboarding_status');
  S.onboardingStatus=r.error?null:(r.data||null);
  return S.onboardingStatus;
}
function openOrganizerSetup(type='group'){
  $('#accountOnboarding')?.classList.add('hidden');
  $('#workspaceSetup')?.classList.remove('hidden');
  const radio=document.querySelector('input[name="organizerType"][value="'+(type==='pro'?'pro':'group')+'"]');if(radio)radio.checked=true;
  const inp=$('#newWorkspace');if(inp&&!inp.value)inp.value=type==='pro'?'Mon organisation SWÉ':'Mon groupe SWÉ';
  setTimeout(()=>inp?.focus(),50);
}
function showAccountOnboarding(){
  $('#accountOnboarding')?.classList.remove('hidden');
  $('#workspaceSetup')?.classList.add('hidden');
}
function renderCoorgOrganizerCta(){
  const card=$('#coorgOrganizerCta');if(!card)return;
  card.classList.toggle('hidden',!isCoorg());
}

async function boot(){
  await loadInvites();
  if(await initSuperAdmin()){
    if(S.isSuperAdmin&&!$('#superAdminPanel').classList.contains('hidden'))window.SWEBoot?.finish();
    return;
  }
  const currentUserId=S.session?.user?.id;
  if(!currentUserId)return toast('Session utilisateur introuvable.');
  const playerAccess=await sb.rpc('get_my_player_account_access_v1');
  S.playerAccountAccess=!playerAccess.error&&playerAccess.data===true;
  if(S.playerAccountAccess)await sb.rpc('ensure_my_global_player_profile',{p_display_name:null});
  await loadOnboardingStatus();
  let membershipQuery=sb.from('workspace_members')
    .select('workspace_id,role,workspaces(name,public_token,public_enabled,rating_group_name)')
    .eq('user_id',currentUserId)
    .eq('active',true)
    .limit(50);
  if(S.testAdminContext)membershipQuery=membershipQuery.eq('workspace_id',S.testAdminContext.workspace_id);
  const {data,error}=await membershipQuery;
  if(error)return toast(error.message);
  S.memberships=Array.isArray(data)?data:[];
  if(!S.memberships.length){
    S.workspace=null;S.organizerAccess=null;
    renderWorkspaceSwitcher();renderOrganizerAccessBanner();
    await loadMyPlayerDashboard();
    document.querySelectorAll('.tabs .tab').forEach(t=>t.style.display=t.dataset.view==='myplayer'?'':'none');
    setView('myplayer');
    $('#workspaceName').textContent='Mon profil joueur SWÉ';
    if(!S.playerAccountAccess||S.onboardingStatus?.completed){
      $('#accountOnboarding')?.classList.add('hidden');
      $('#workspaceSetup')?.classList.add('hidden');
    }else showAccountOnboarding();
    S.spacesReady=true;window.SWE_SPACES?.apply();sweWrappedResume();
    return;
  }
  const requestedWorkspace=new URLSearchParams(location.search).get('workspace');
  const stored=S.testAdminContext?.workspace_id||requestedWorkspace||localStorage.getItem('swe_workspace_id');
  const chosen=S.memberships.find(x=>String(x.workspace_id)===String(stored))||S.memberships[0];
  S.workspace={id:chosen.workspace_id,name:chosen.workspaces?.name||'SWÉ Tournament 5/5',rating_group_name:chosen.workspaces?.rating_group_name||'',role:chosen.role,public_token:chosen.workspaces?.public_token||null,public_enabled:chosen.workspaces?.public_enabled!==false};
  if(!S.testAdminContext)localStorage.setItem('swe_workspace_id',S.workspace.id);
  $('#workspaceSetup').classList.add('hidden');$('#accountOnboarding')?.classList.add('hidden');
  S.organizerAccess=null;
  renderWorkspaceSwitcher();renderOrganizerAccessBanner();
  await loadSportsVenues();
  await loadAll();
  await loadMyPlayerDashboard();
  $('#workspaceName').textContent=S.workspace.name+' • '+(S.workspace.role==='admin'?'Administrateur':(hasTemporaryAdmin()?'Co-organisateur • Admin temporaire':'Co-organisateur'));
  applyPermissions();renderCoorgOrganizerCta();subscribeRealtime();startSafeAppSync();
  if(S.testAdminContext){
    const target=S.tournaments.find(t=>t.id===S.testAdminContext.tournament_id);
    if(!target)return toast('Tournoi test introuvable dans cet espace.');
    S.activeTour=target.id;await loadTournament();renderAll();setView('tournaments');
    if(!document.getElementById('testAdminReturn')){const a=document.createElement('a');a.id='testAdminReturn';a.href='/forssadmin/';a.textContent='← Retour au Super Admin';a.className='btn';document.getElementById('workspaceName').after(a);}
  }else{
    const startMode=new URLSearchParams(location.search).get('start');
    if(startMode==='player')setView('myplayer');else if(startMode==='home')setView('home');
    if(startMode==='player'||startMode==='home')consumeStartMode();
  }
  S.spacesReady=true;window.SWE_SPACES?.apply();
}
$('#createWorkspace').onclick=async()=>{
  const btn=$('#createWorkspace');const name=$('#newWorkspace')?.value.trim();
  if(!name)return toast('Indique le nom de ton groupe ou de ton organisation.');
  const type=document.querySelector('input[name="organizerType"]:checked')?.value||'group';
  btn.disabled=true;btn.textContent='Création…';
  try{
    const {data:workspaceId,error}=await sb.rpc('create_organizer_workspace_trial',{p_name:name,p_organizer_type:type});
    if(error)throw error;if(!workspaceId)throw new Error('Impossible de créer l’espace.');
    localStorage.setItem('swe_workspace_id',workspaceId);
    toast('Espace créé • tes 2 mois d’essai commencent maintenant 🎁');
    await boot();window.SWE_SPACES?.switchSpace('management');setView('home');
  }catch(error){toast(friendlyAuthError(error))}
  finally{btn.disabled=false;btn.textContent="Créer mon espace et démarrer l’essai"}
};
$('#cancelWorkspaceSetup')?.addEventListener('click',()=>{
  $('#workspaceSetup')?.classList.add('hidden');
  if(!S.workspace&&!S.onboardingStatus?.completed)showAccountOnboarding();
});
$('#workspaceSwitcher')?.addEventListener('change',e=>{localStorage.setItem('swe_workspace_id',e.target.value);location.reload();});


document.addEventListener('change',e=>{if(e.target?.id==='saWorkspaceFilter')renderSuperAdminWorkspaces();});
document.addEventListener('click',async e=>{
  const intent=e.target?.closest?.('[data-onboarding-intent]')?.dataset.onboardingIntent;
  if(intent==='player'){
    const b=e.target.closest('[data-onboarding-intent]');b.disabled=true;
    const {error}=await sb.rpc('complete_my_onboarding',{p_intent:'player'});b.disabled=false;
    if(error)return toast(error.message);S.onboardingStatus={...(S.onboardingStatus||{}),completed:true,primary_intent:'player'};
    $('#accountOnboarding')?.classList.add('hidden');$('#workspaceSetup')?.classList.add('hidden');setView('myplayer');toast('Profil joueur activé ⚽');return;
  }
  if(intent==='organizer'){openOrganizerSetup('group');return;}
  if(e.target?.id==='becomeOrganizer'||e.target?.id==='coorgCreateOwnWorkspace'){openOrganizerSetup('group');$('#workspaceSetup')?.scrollIntoView({behavior:(matchMedia('(pointer:coarse)').matches?'auto':'smooth'),block:'start'});return;}
  if(e.target?.id==='trialChoosePlan'){setView('home');const settings=$('#homeSettingsDisclosure');if(settings)settings.open=true;setTimeout(()=>$('#homeEcosystemCard')?.scrollIntoView({behavior:(matchMedia('(pointer:coarse)').matches?'auto':'smooth'),block:'start'}),100);return;}
});

async function loadInvites(){
  const box=$('#inviteList');box.innerHTML='';
  const userEmail=(S.session?.user?.email||'').trim().toLowerCase();
  if(!userEmail){$('#inviteBox').classList.add('hidden');return}
  const {data,error}=await sb.from('workspace_invites')
    .select('id,email,role,workspace_id,payment_responsibility,payment_status,workspaces(name)')
    .is('accepted_at',null)
    .ilike('email',userEmail);
  if(error){$('#inviteBox').classList.add('hidden');return}
  let mine=(data||[]).filter(i=>(i.email||'').trim().toLowerCase()===userEmail);
  if(inviteIdFromUrl)mine=mine.sort((a,b)=>(a.id===inviteIdFromUrl?-1:0)-(b.id===inviteIdFromUrl?-1:0));
  $('#inviteBox').classList.toggle('hidden',!mine.length);
  mine.forEach(i=>{
    // A paid invitation has its own checkout; never show the free acceptance action.
    if(i.role==='coorganizer'&&i.payment_responsibility==='invitee'){
      const d=document.createElement('div');d.className='swe-selfpay-invite';d.dataset.selfpayInvite=i.id;
      d.textContent='Chargement de ton invitation co-gestionnaire…';box.appendChild(d);return;
    }
    const d=document.createElement('div');d.className='player';
    d.innerHTML='<b>Invitation à rejoindre '+esc(i.workspaces?.name||'SWÉ TOURNAMENT 5/5')+'</b><div class="muted" style="margin-top:4px">Connecté avec '+esc(userEmail)+'. Clique ci-dessous pour devenir co-organisateur.</div>';
    const b=document.createElement('button');b.textContent=inviteIdFromUrl===i.id?'✅ Accepter et accéder au groupe':'✅ Accepter l’invitation';b.className='primary';b.style.marginTop='8px';
    b.onclick=async()=>{
      const {error}=await sb.rpc('accept_workspace_invite',{p_invite_id:i.id});
      if(error)return toast(error.message);
      if(i.workspace_id)localStorage.setItem('swe_workspace_id',i.workspace_id);
      if(inviteIdFromUrl===i.id){
        const url=new URL(APP_URL);
        url.searchParams.set('space','management');
        url.searchParams.set('workspace',i.workspace_id);
        location.replace(url.href);return;
      }
      history.replaceState({},'',APP_URL);
      toast('Invitation acceptée ✅');
      await boot();setView('home');
    };
    d.appendChild(b);box.appendChild(d)
  });
  window.SWECoorganizerInvites?.refresh();
  if(inviteIdFromUrl)document.dispatchEvent(new Event('swe:invites-loaded'));
}
async function loadAll(){
  if(!S.workspace)return;
  const w=S.workspace.id,user=S.session?.user?.id;
  managerReads++;
  try{
    const loaded=await readWorkspace(w,user);
    if(loaded&&sameWorkspace(w,user))managerRefreshAt=Date.now();
  }finally{managerReads--;}
}
async function readWorkspace(w,user){
  let r;
  const {data:overview,error}=await sb.rpc('get_manager_overview_v1',{p_workspace_id:w});
  if(!sameWorkspace(w,user))return;
  if(error||!overview){
    console.warn('SWÉ espace',error?.message);
    toast('Chargement de l’espace impossible. Actualise la page.');
    return;
  }
  S.withdrawalCoolers=overview.withdrawal_coolers||{};
  S.adminProfile=overview.settings?.admin_profile||null;
  r=await sb.from('workspace_members').select('user_id,role,active').eq('workspace_id',w);
  if(!sameWorkspace(w,user))return;
  S.members=r.data||[];
  S.coorgCount=Number(overview.count||0);
  S.organizerAccess=overview.access||null;
  renderOrganizerAccessBanner();
  if(overview.features)S.workspaceFeatures={...S.workspaceFeatures,...overview.features};
  if(overview.commercial)S.commercialAccess={...S.commercialAccess,...overview.commercial};
  if(S.commercialAccess.special_access_enabled){S.workspaceFeatures={...S.workspaceFeatures,tournaments_enabled:true,league_enabled:true,rankings_enabled:true,third_half_enabled:true,player_ratings_enabled:true,top_player_enabled:true,match_ratings_enabled:true,team_review_enabled:true};}
  S.billingStatus=overview.billing||null;
  S.organizerSettings=overview.settings||null;
  S.playerRequests=overview.requests||[];
  S.playerRequestsRead={workspace:w,user,at:Date.now()};
  S.identityLinkRequests=overview.links||[];
  S.myRatings=[];
  if(isAdmin()){
    S.myPermissions={can_invite_coorganizers:true,can_enter_scores:true,can_add_members:true,can_delete_members:true,can_create_tournaments:true,can_view_players:true,can_generate_teams:true,temporary_admin_until:null};
    r=await sb.from('workspace_invites').select('id,email,role,accepted_at,created_at').eq('workspace_id',w).order('created_at',{ascending:false});S.invites=r.data||[];
    S.coorgs=overview.coorganizers||[];
  }else if(isCoorg()){
    S.invites=[];S.coorgs=[];
    r=await sb.rpc('get_my_coorganizer_permissions',{p_workspace_id:w});
    if(r.error)console.error('permissions coorganisateur',r.error);
    const mp=Array.isArray(r.data)?(r.data[0]||null):r.data;
    S.myPermissions={can_invite_coorganizers:false,can_enter_scores:false,can_add_members:false,can_delete_members:false,can_create_tournaments:false,can_view_players:true,can_generate_teams:false,can_generate_team_codes:false,can_edit_player_personal_info:false,temporary_admin_until:null,...(mp||{})};
    if(S.workspaceFeatures.player_ratings_enabled){
      r=await sb.rpc('get_my_player_skill_ratings',{p_workspace_id:w});
      if(!r.error)S.myRatings=Array.isArray(r.data)?r.data:[];
    }
  }else{S.invites=[];S.coorgs=[];}
  if(isAdmin()){
    r=await sb.rpc('get_admin_workspace_players',{p_workspace_id:w});S.players=r.data||[];
    r=await sb.rpc('get_manager_player_contacts',{p_workspace_id:w});S.contacts=r.error?[]:(r.data||[]);
    if(S.workspaceFeatures.player_ratings_enabled){
      r=await sb.rpc('get_admin_player_skill_reviews',{p_workspace_id:w});S.skillReviews=r.error?[]:(r.data||[]);
      r=await sb.rpc('get_my_player_skill_ratings',{p_workspace_id:w});if(!r.error)S.myRatings=Array.isArray(r.data)?r.data:[];
    }else{S.skillReviews=[];S.myRatings=[];}
    r=await sb.rpc('get_manager_player_team_codes',{p_workspace_id:w});S.teamCodes=r.error?[]:(r.data||[]);
  }else{
    if(isCoorg()){
      r=await sb.rpc('workspace_roster64',{p_workspace_id:w});
      if(r.error){console.error('players safe',r.error);S.players=[];toast('Impossible de charger la liste des joueurs.')}
      else S.players=Array.isArray(r.data)?r.data:[];
      if(S.myPermissions.can_edit_player_personal_info){
        r=await sb.rpc('get_manager_player_contacts',{p_workspace_id:w});S.contacts=r.error?[]:(r.data||[]);
      }else S.contacts=[];
      if(S.myPermissions.can_generate_team_codes){
        r=await sb.rpc('get_manager_player_team_codes',{p_workspace_id:w});S.teamCodes=r.error?[]:(r.data||[]);
      }else S.teamCodes=[];
    }else {S.players=[];S.contacts=[];S.teamCodes=[];}
    S.skillReviews=[];
  }
  // Historical identity alias: preserve locked team sheets, present a single player profile.
  S.playerAliases={};
  if(isAdmin()||isCoorg()){
    const aliases=await sb.rpc('get_workspace_player_identity_aliases',{p_workspace_id:w});
    if(!aliases.error&&Array.isArray(aliases.data)){
      for(const a of aliases.data)S.playerAliases[String(a.source_player_id)]=String(a.canonical_player_id);
      S.players=S.players.filter(x=>!S.playerAliases[String(x.id)]);
      S.skillReviews=S.skillReviews.map(a=>({...a,player_id:S.playerAliases[String(a.player_id)]||a.player_id}));
      S.myRatings=S.myRatings.map(a=>({...a,player_id:S.playerAliases[String(a.player_id)]||a.player_id}));
    }
  }
  // Merge historical player identities for all-time tournament participation counts.
  S.playerParticipations=null;
  if(isAdmin()||isCoorg()){
    const participationRes=await sb.rpc('get_workspace_player_participation_counts_v1',{p_workspace_id:w});
    if(!participationRes.error&&Array.isArray(participationRes.data)){
      S.playerParticipations={};
      for(const row of participationRes.data){
        const id=canonicalPlayerId(row.player_id);
        S.playerParticipations[id]=(S.playerParticipations[id]||0)+Number(row.participations||0);
      }
    }else if(participationRes.error){
      console.warn('SWÉ participations non chargées',participationRes.error);
    }
  }
  if(isAdmin()||isCoorg()){
    if(S.workspaceFeatures.player_ratings_enabled){
      r=await sb.rpc('get_player_skill_aggregates',{p_workspace_id:w});
      S.skillAggregates=r.error?[]:(Array.isArray(r.data)?r.data:[]);
      const aggregateMap=new Map();
      for(const a of S.skillAggregates){
        const canonicalId=canonicalPlayerId(a.player_id);
        if(!aggregateMap.has(canonicalId)){aggregateMap.set(canonicalId,{...a,player_id:canonicalId});continue}
        const previous=aggregateMap.get(canonicalId),n1=Number(previous.voter_count||0),n2=Number(a.voter_count||0),total=n1+n2;
        for(const field of ['avg_rating','avg_cardio','avg_dribble','avg_collectif','avg_frappe']){
          const v1=Number(previous[field]),v2=Number(a[field]);
          previous[field]=total&&Number.isFinite(v1)&&Number.isFinite(v2)?(v1*n1+v2*n2)/total:(Number.isFinite(v1)?v1:v2);
        }
        previous.voter_count=total;
        if(n2>n1)previous.top_role=a.top_role;
      }
      S.skillAggregates=[...aggregateMap.values()];
    }else S.skillAggregates=[];
    r=await sb.rpc('get_my_linked_player_id',{p_workspace_id:w});
    S.myLinkedPlayerId=r.error?null:(r.data||null);
  }else {S.skillAggregates=[];S.myLinkedPlayerId=null;}
  S.coorgQuotaRequest=overview.quota||null;
  r=await sb.from('seasons').select('*').eq('workspace_id',w).order('starts_on',{ascending:false});S.seasons=r.data||[];
  r=await sb.from('leagues').select('*').eq('workspace_id',w).order('created_at',{ascending:false});S.leagues=r.data||[];
  if(S.leagues.length){
    const lids=S.leagues.map(x=>x.id);
    r=await sb.from('league_players').select('*').in('league_id',lids);S.leaguePlayers=r.data||[];
  }else S.leaguePlayers=[];
  if(!S.activeLeague){const al=S.leagues.find(l=>l.status==='active')||S.leagues[0];S.activeLeague=al?.id||null;}
  r=await sb.from('tournaments').select('*').eq('workspace_id',w).order('tournament_date',{ascending:false});S.tournaments=r.data||[];if(!r.error&&isAdmin())initRevolutDefaults(w);
  if(isAdmin()&&S.workspaceFeatures.third_half_enabled){r=await sb.rpc('admin_get_third_half_assignments_v1',{p_workspace_id:w});S.thirdHalfAssignments=r.error?[]:(Array.isArray(r.data)?r.data:[]);}else S.thirdHalfAssignments=[];
  const registrationTourIds=S.tournaments.filter(t=>t.status!=='finished').map(t=>t.id);
  if(registrationTourIds.length){const registrations=await sb.from('tournament_players').select('tournament_id,player_id').in('tournament_id',registrationTourIds).eq('present',true).neq('registration_status','cancelled');S.thirdHalfRegistrations=registrations.error?[]:registrations.data||[];}else S.thirdHalfRegistrations=[];
  if(!S.activeTour){const next=S.tournaments.find(t=>t.status!=='finished');S.activeTour=next?next.id:null;}
  await loadTournament();
  const editingReview=document.activeElement?.closest?.('.player-skill-review');
  if(!editingReview)renderAll();
  return true;
}
async function refreshTournamentState(tid){
  if(!tid)return;
  const r=await sb.from('tournaments').select('teams_published_at,rotation_state,rotation_mode').eq('id',tid).single();
  const t=S.tournaments.find(x=>String(x.id)===String(tid));
  if(!r.error&&r.data&&t)Object.assign(t,r.data);
}
async function loadTournament(){
  const t=currentTour();if(!t){S.tPlayers=[];S.teams=[];S.teamPlayers=[];S.matchAssignments=[];S.matches=[];S.goals=[];S.teamBalanceScores=[];S.teamReviewState=null;return}let r;
  r=await sb.from('tournament_players').select('*').eq('tournament_id',t.id);S.tPlayers=r.data||[];
  r=await sb.from('teams').select('*').eq('tournament_id',t.id).order('created_at');S.teams=r.data||[];
  const tids=S.teams.map(x=>x.id);if(tids.length){r=await sb.from('team_players').select('*').in('team_id',tids);S.teamPlayers=r.data||[]}else S.teamPlayers=[];
  r=await sb.from('matches').select('*').eq('tournament_id',t.id).order('match_order');S.matches=r.data||[];
  const mids=S.matches.map(x=>x.id);
  if(mids.length){
    r=await sb.from('goals').select('*').in('match_id',mids).order('created_at');S.goals=r.data||[];
    r=await sb.from('match_player_assignments').select('*').in('match_id',mids);S.matchAssignments=r.data||[];
  }else{S.goals=[];S.matchAssignments=[];}
  const scoreRes=await sb.rpc('get_tournament_team_balance_scores',{p_tournament_id:t.id});
  S.teamBalanceScores=scoreRes.error?[]:(scoreRes.data||[]);
  S.teamReviewState=null;
  if(t.format!=='league'&&S.workspaceFeatures.team_review_enabled){
    const reviewRes=await sb.rpc('get_tournament_team_review_state',{p_tournament_id:t.id});
    if(!reviewRes.error)S.teamReviewState=reviewRes.data||null;
  }
  await refreshTournamentState(t.id);
  renderMatchPitchSelect();
}
const THIRD_HALF_PAYMENT_MODES={
  event_online:'Paiement en ligne',
  event_arena:'Paiement direct à l’Arena',
  cooler_online:'Participation en ligne à la glacière',
  cooler_cash:'Participation main à main'
};
function currentTour(){return S.tournaments.find(x=>x.id===S.activeTour)} function canonicalPlayerId(id){return S.playerAliases?.[String(id)]||String(id)} function p(id){return S.players.find(x=>String(x.id)===canonicalPlayerId(id))} function tm(id){return S.teams.find(x=>x.id===id)}

function samePlayerRoster(left,right){
  const a=[...new Set((left||[]).map(String))].sort();
  const b=[...new Set((right||[]).map(String))].sort();
  return a.length===b.length&&a.every((id,index)=>id===b[index]);
}
function matchTeamPlayerIds(matchId,teamId){
  const match=S.matches.find(m=>String(m.id)===String(matchId));
  const rows=S.matchAssignments.filter(a=>String(a.match_id)===String(matchId));
  const officialRoster=teamPlayerIds(teamId);
  const isScheduledQualification=!!match&&match.competition_type==='championship_qualification'&&match.format_stage==='qualification'&&match.status==='scheduled';
  if(isScheduledQualification){
    const sides=[match.home_team_id,match.away_team_id].filter(Boolean);
    const assignmentsMatchOfficial=sides.length===2&&sides.every(sideId=>samePlayerRoster(
      rows.filter(a=>String(a.team_id||'')===String(sideId)).map(a=>a.player_id),
      teamPlayerIds(sideId)
    ));
    // A calendar correction must never make a scheduled Conquête lose a whole side.
    // Until the stored sheet is reconciled, the confirmed team composition is authoritative.
    if(!assignmentsMatchOfficial)return officialRoster;
  }
  if(rows.length)return rows.filter(a=>String(a.team_id||'')===String(teamId||'')).map(a=>a.player_id);
  return officialRoster;
}
function ratingForMatchPlayer(match,playerId,teamId,goalRows=S.goals){
  if(!match||!teamId||(window.SWERatingV2?.v2(match)&&match.status!=='finished'))return null;
  const hs=Number(match.home_score||0),as=Number(match.away_score||0);
  const isHome=String(teamId)===String(match.home_team_id),isAway=String(teamId)===String(match.away_team_id);
  if(!isHome&&!isAway)return null;
  const own=isHome?hs:as,opp=isHome?as:hs;
  const difference=own-opp;
  const base=difference>2?7:difference>0?6:difference===0?5:difference>=-2?4:difference>=-5?3:2;
  const mg=(goalRows||[]).filter(g=>String(g.match_id)===String(match.id));
  const goals=mg.filter(g=>String(g.scorer_player_id)===String(playerId)&&!g.is_own_goal).length;
  const assists=mg.filter(g=>String(g.assister_player_id||'')===String(playerId)).length;
  const ownGoals=mg.filter(g=>g.is_own_goal&&String(g.scorer_player_id)===String(playerId)).length;
  if(window.SWERatingV2?.v2(match))return window.SWERatingV2.grade({match,teamId,playerId,goals,assists,ownGoals});
  return {rating:Math.max(0,Math.min(10,base+goals+(assists*.5)-ownGoals)),base,goals,assists,ownGoals,result:own>opp?'V':(own===opp?'N':'D')};
}
function topPlayersFromData(matchRows,goalRows,assignmentRows,playerRows,tournamentIds=null){
  const matchMap=new Map((matchRows||[]).filter(m=>!tournamentIds||tournamentIds.has(m.tournament_id)).map(m=>[m.id,m]));
  const stats=new Map((playerRows||[]).map(pl=>[pl.id,{id:pl.id,name:pl.name,guest:pl.is_group_member===false,total:0,matches:0,g:0,a:0,avg:0}]));
  (assignmentRows||[]).forEach(a=>{
    const m=matchMap.get(a.match_id);if(!m||!a.team_id||!stats.has(a.player_id)||(window.SWERatingV2?.v2(m)&&m.status!=='finished'))return;
    const r=ratingForMatchPlayer(m,a.player_id,a.team_id,goalRows);if(!r)return;
    const s=stats.get(a.player_id);s.total+=r.rating;s.matches++;s.g+=r.goals;s.a+=r.assists;
  });
  return [...stats.values()].filter(x=>x.matches).map(x=>({...x,avg:x.total/x.matches}))
    .sort((a,b)=>b.avg-a.avg||b.g-a.g||b.a-a.a||a.name.localeCompare(b.name));
}

async function renderSeasonScorerSummary(){
  const box=$('#seasonScorerSummary');if(!box)return;
  const activeSeason=S.seasons.find(s=>s.is_active)||S.seasons[0];
  if(!activeSeason){box.innerHTML='<p class="muted">Aucune saison active.</p>';return}
  const tournaments=S.tournaments.filter(t=>t.season_id===activeSeason.id&&t.format!=='league');
  const tids=tournaments.map(t=>t.id);
  if(!tids.length){
    box.innerHTML='<div class="readonly-note"><b>'+esc(activeSeason.name)+'</b><div style="margin-top:5px">Aucun tournoi n’est rattaché à cette saison. Les statistiques des tournois hors saison restent visibles uniquement dans chaque tournoi.</div></div>';
    return;
  }
  const {data:matches,error:me}=await sb.from('matches').select('*').in('tournament_id',tids);
  if(me)throw me;
  const mids=(matches||[]).map(m=>m.id);
  if(!mids.length){
    box.innerHTML='<div class="readonly-note"><b>'+esc(activeSeason.name)+'</b><div style="margin-top:5px">'+tournaments.length+' tournoi'+(tournaments.length>1?'s':'')+' rattaché'+(tournaments.length>1?'s':'')+', mais aucun match enregistré.</div></div>';
    return;
  }
  const {data:goals,error:ge}=await sb.from('goals').select('*').in('match_id',mids);
  if(ge)throw ge;
  const stats=new Map(S.players.map(x=>[x.id,{id:x.id,name:x.name,is_group_member:x.is_group_member,g:0,a:0}]));
  (goals||[]).forEach(g=>{
    if(!g.is_own_goal&&stats.has(g.scorer_player_id))stats.get(g.scorer_player_id).g++;
    if(g.assister_player_id&&stats.has(g.assister_player_id))stats.get(g.assister_player_id).a++;
  });
  let scor=[...stats.values()].filter(x=>x.g).sort((a,b)=>b.g-a.g||b.a-a.a||a.name.localeCompare(b.name));
  let ass=[...stats.values()].filter(x=>x.a).sort((a,b)=>b.a-a.a||b.g-a.g||a.name.localeCompare(b.name));
  scor=competitionRanks(scor,'g');ass=competitionRanks(ass,'a');


  const scorHtml=scor.map(x=>'<div class="rank '+(x.is_group_member===false?'guest-row':'')+'"><b>'+x.rank+'</b><span>'+esc(x.name)+(x.is_group_member===false?' <span class="guest-badge">'+esc(guestLabel(p(x.id)))+'</span>':'')+'</span><b class="right">'+x.g+' but'+(x.g>1?'s':'')+'</b></div>').join('')||'<p class="muted">Aucun but enregistré.</p>';
  const assHtml=ass.map(x=>'<div class="rank '+(x.is_group_member===false?'guest-row':'')+'"><b>'+x.rank+'</b><span>'+esc(x.name)+(x.is_group_member===false?' <span class="guest-badge">'+esc(guestLabel(p(x.id)))+'</span>':'')+'</span><b class="right">'+x.a+' passe'+(x.a>1?'s':'')+'</b></div>').join('')||'<p class="muted">Aucune passe enregistrée.</p>';

  box.innerHTML=
    '<div class="readonly-note"><b>📅 '+esc(activeSeason.name)+'</b><div style="margin-top:5px">'+tournaments.length+' tournoi'+(tournaments.length>1?'s':'')+' rattaché'+(tournaments.length>1?'s':'')+'. Seuls ces tournois sont cumulés dans les classements de saison.</div></div>'+
    '<div class="grid g2" style="margin-top:10px"><div class="player"><b>⚽ Buteurs cumulés</b><div style="margin-top:8px">'+scorHtml+'</div></div><div class="player"><b>🎯 Passeurs cumulés</b><div style="margin-top:8px">'+assHtml+'</div></div></div>';
}

function coorgInviteLink(inv){
  return APP_URL+'?invite='+encodeURIComponent(inv.id)+'&email='+encodeURIComponent(inv.email||'');
}
function coorgInviteMessage(inv){
  const link=coorgInviteLink(inv);
  return '⚽ SWÉ TOURNAMENT 5/5\n\n'+
    'Tu es invité à rejoindre SWÉ Tournament en tant que co-gestionnaire.\n\n'+
    'Pour activer ton accès :\n'+
    '1. Ouvre le lien ci-dessous.\n'+
    '2. Ajoute un mot de passe puis clique sur « Crée ton compte » avec l’adresse e-mail indiquée.\n'+
    '3. Une fois connecté, accepte l’invitation.\n\n'+
    '⚠️ IMPORTANT : ne modifie pas l’adresse e-mail indiquée. L’invitation est liée à cette adresse : '+inv.email+'\n\n'+
    '🎯 TON RÔLE\n'+
    'Dans ton espace, tu peux notamment évaluer les joueurs que tu connais suffisamment. Tu n’es pas obligé de noter tout le monde : si tu ne connais pas assez un joueur, ne le note pas.\n\n'+
    'Les évaluations doivent être objectives, impartiales et faites sans concertation. Elles seront croisées avec celles d’autres co-gestionnaires afin d’obtenir une vision plus homogène des joueurs et d’aider SWÉ Tournament à générer des équipes aléatoires mais mieux équilibrées. ⚖️\n\n'+
    '🔒 CONFIDENTIALITÉ\n'+
    'Ton rôle de co-gestionnaire/notateur ainsi que tes notes individuelles doivent rester confidentiels. Les autres évaluateurs travaillent également de manière indépendante afin d’éviter toute pression ou influence.\n\n'+
    '💬 GROUPE PRIVÉ TELEGRAM\nRejoins le groupe privé des co-gestionnaires. Il sert uniquement à signaler un problème, proposer une modification ou partager une idée d’amélioration de SWÉ Tournament. Les échanges et informations concernant les évaluations restent confidentiels.\n👉 https://t.me/+y3iSlJ7qLzVmMzYx\n\n'+
    'Si tu souhaites t’impliquer davantage dans l’organisation ou l’évolution de SWÉ Tournament, rapproche-toi directement de moi en privé. 👊🏽\n\n'+
    'Adresse du compte : '+inv.email+'\n\n'+
    'Lien d’invitation :\n'+link+'\n\n'+
    'Merci pour ton aide 👊🏽⚽️';
}
function renderAccess(){
  const box=$('#memberList');if(!box)return;
  if(isCoorg()){
    box.innerHTML='<div class="player"><b>👥 Co-organisateurs</b><div class="muted" style="margin-top:5px">Il y a actuellement <b>'+S.coorgCount+'</b> co-organisateur'+(S.coorgCount>1?'s':'')+' dans l’espace.'+(S.myPermissions.can_invite_coorganizers?' Tu es autorisé à envoyer des invitations.':' Seul un utilisateur autorisé par l’administrateur peut envoyer une invitation.')+'</div></div>';
    if(S.lastCreatedInvite&&S.myPermissions.can_invite_coorganizers){
      const i=S.lastCreatedInvite;
      const d=document.createElement('div');d.className='player';
      d.innerHTML='<b>Dernière invitation créée : '+esc(i.email||'')+'</b><div class="muted" style="margin-top:4px">Envoie ce lien à la personne concernée.</div>';
      const row=document.createElement('div');row.className='row';row.style.marginTop='8px';
      const copy=document.createElement('button');copy.textContent='🔗 Copier le lien';
      const wa=document.createElement('button');wa.textContent='📲 WhatsApp';wa.className='primary';
      const inv={id:i.id,email:i.email};
      copy.onclick=async()=>{try{await navigator.clipboard.writeText(coorgInviteLink(inv));toast('Lien copié ✅')}catch(e){toast('Copie impossible.')}};
      wa.onclick=()=>window.open('https://wa.me/?text='+encodeURIComponent(coorgInviteMessage(inv)),'_blank','noopener');
      row.append(copy,wa);d.appendChild(row);box.appendChild(d);
    }
    return;
  }
  if(!isAdmin())return;
  const activeCo=S.coorgs.filter(x=>x.active);
  const suspendedCo=S.coorgs.filter(x=>!x.active);
  const pending=S.invites.filter(x=>!x.accepted_at);
  const fmt=d=>d?new Date(d).toLocaleDateString('fr-FR'):'';

  const lim=Number(S.workspaceFeatures.max_coorganizers||0),cap=Number(S.workspaceFeatures.max_coorganizers_cap||100);
  box.innerHTML='<div class="player" style="background:#f7fbf8"><b>Limite de co-gestionnaires</b><div class="muted" style="margin-top:5px">Autorisation actuelle : <b>'+activeCo.length+' / '+lim+'</b>. Les accès inclus et les accès achetés sont cumulés automatiquement.</div>'+(S.coorgQuotaRequest?.status==='pending'?'<div class="muted" style="margin-top:6px;color:#b45309">⏳ Demande en attente pour passer à <b>'+Number(S.coorgQuotaRequest.requested_limit||lim)+'</b>.</div>':'<div class="muted" style="margin-top:6px">Besoin de plus d’accès ? Ajoute-les directement depuis l’accueil : activation automatique après paiement.</div>')+'</div>'+
    '<div class="muted" style="margin-bottom:8px"><b>'+activeCo.length+' / '+lim+' co-organisateur'+(activeCo.length>1?'s':'')+' actif'+(activeCo.length>1?'s':'')+'</b> • '+suspendedCo.length+' suspendu'+(suspendedCo.length>1?'s':'')+' • '+pending.length+' invitation'+(pending.length>1?'s':'')+' en attente</div>';

  S.coorgs.forEach(c=>{
    const d=document.createElement('div');d.className='player';
    const linked=(S.players||[]).find(p=>String(p.id)===String(c.linked_player_id||''));
    d.innerHTML='<div class="row"><span style="flex:1"><b>'+esc(c.email||'Co-organisateur')+'</b><div class="muted">Co-organisateur depuis le '+fmt(c.created_at)+'</div></span><span style="font-weight:700;color:'+(c.active?'#15803d':'#b45309')+'">'+(c.active?'🟢 Actif':'⏸️ Suspendu')+'</span></div>'+
      '<div style="margin-top:9px;padding:10px;border:1px solid '+(linked?'#b7ddc9':'#dbe7f5')+';border-radius:12px;background:'+(linked?'#f2faf6':'#f7faff')+'"><b>👤 Membre du groupe associé</b><div class="muted" style="margin-top:4px">'+(linked?'✅ '+esc(linked.name)+' • liaison active avec son ID SWÉ':'Aucun membre rattaché. Associe son compte au joueur correspondant dans ton groupe.')+'</div></div>';
    if(!linked){
      const used=new Set(S.coorgs.map(x=>x.linked_player_id).filter(Boolean).map(String));
      const eligible=(S.players||[]).filter(p=>p.active&&p.is_group_member!==false&&!used.has(String(p.id)));
      const linkRow=document.createElement('div');linkRow.className='row';linkRow.style.cssText='margin-top:8px;align-items:stretch;flex-wrap:wrap';
      const playerSelect=document.createElement('select');playerSelect.style.cssText='flex:1;min-width:210px';
      playerSelect.innerHTML='<option value="">Choisir le membre correspondant…</option>'+eligible.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('');
      const linkButton=document.createElement('button');linkButton.className='primary';linkButton.textContent='🔗 Rattacher ce membre';linkButton.disabled=!eligible.length;
      linkButton.onclick=async()=>{
        const playerId=playerSelect.value;if(!playerId)return toast('Choisis d’abord le membre correspondant.');
        const player=eligible.find(p=>String(p.id)===String(playerId));
        if(!confirm('Rattacher définitivement '+(c.email||'ce co-organisateur')+' à '+(player?.name||'ce membre')+' ?\n\nLes statistiques seront réunies sous le même ID SWÉ.'))return;
        linkButton.disabled=true;playerSelect.disabled=true;
        const {error}=await sb.rpc('admin_link_coorganizer_player_v1',{p_workspace_id:S.workspace.id,p_user_id:c.user_id,p_player_id:playerId});
        if(error){linkButton.disabled=false;playerSelect.disabled=false;return toast(error.message);}
        c.linked_player_id=playerId;toast('Co-organisateur rattaché au membre ✅');renderPermissions();renderAccess();
      };
      linkRow.append(playerSelect,linkButton);d.appendChild(linkRow);
    }
    const actions=document.createElement('div');actions.className='row';actions.style.marginTop='8px';actions.style.flexWrap='wrap';
    const suspend=document.createElement('button');suspend.textContent=c.active?'⏸️ Suspendre':'▶️ Réactiver';
    suspend.onclick=async()=>{
      if(!confirm(c.active?'Suspendre ce co-organisateur ? Il perdra immédiatement l’accès à l’espace.':'Réactiver ce co-organisateur ?'))return;
      suspend.disabled=true;
      const {error}=await sb.rpc('admin_set_coorganizer_active',{p_workspace_id:S.workspace.id,p_user_id:c.user_id,p_active:!c.active});
      suspend.disabled=false;if(error)return toast(error.message);
      toast(c.active?'Co-organisateur suspendu.':'Co-organisateur réactivé.');
      await loadAll();
    };
    const del=document.createElement('button');del.className='danger smallbtn';del.textContent='🗑 Supprimer';
    del.onclick=async()=>{
      if(!confirm('Supprimer définitivement '+(c.email||'ce co-organisateur')+' de l’organisation ?\n\nIl n’aura plus accès à cet espace.'))return;
      del.disabled=true;
      const {error}=await sb.rpc('admin_remove_coorganizer',{p_workspace_id:S.workspace.id,p_user_id:c.user_id});
      del.disabled=false;if(error)return toast(error.message);
      toast('Co-organisateur supprimé.');
      await loadAll();
    };
    actions.append(suspend,del);d.appendChild(actions);box.appendChild(d);
  });

  pending.forEach(i=>{
    const d=document.createElement('div');d.className='player';
    d.innerHTML='<div class="row"><span style="flex:1"><b>'+esc(i.email)+'</b><div class="muted">Invitation créée le '+fmt(i.created_at)+' • Aucun e-mail automatique n’est envoyé.</div></span><span style="font-weight:700;color:#b45309">🟠 En attente</span></div>';
    const actions=document.createElement('div');actions.className='row';actions.style.marginTop='8px';actions.style.flexWrap='wrap';
    const copy=document.createElement('button');copy.textContent='🔗 Copier le lien';
    const wa=document.createElement('button');wa.textContent='📲 WhatsApp';wa.className='primary';
    const cancel=document.createElement('button');cancel.textContent='Annuler';cancel.className='danger smallbtn';
    copy.onclick=async()=>{
      const link=coorgInviteLink(i);
      try{await navigator.clipboard.writeText(link);toast('Lien d’invitation copié ✅')}catch(e){toast('Impossible de copier automatiquement.')}
    };
    wa.onclick=()=>window.open('https://wa.me/?text='+encodeURIComponent(coorgInviteMessage(i)),'_blank','noopener');
    cancel.onclick=async()=>{
      if(!confirm("Annuler cette invitation ?"))return;
      const {error}=await sb.from('workspace_invites').delete().eq('id',i.id).eq('workspace_id',S.workspace.id).is('accepted_at',null);
      if(error)return toast(error.message);
      toast('Invitation annulée.');await loadAll();
    };
    actions.append(copy,wa,cancel);d.appendChild(actions);box.appendChild(d);
  });

  if(!S.coorgs.length&&!pending.length)box.innerHTML+='<div class="muted">Aucun co-organisateur pour le moment.</div>';
}

function renderStripeBilling(){
  const card=$('#stripeBillingCard');if(!card)return;
  card.classList.toggle('hidden',!isAdmin());
  if(!isAdmin())return;
  const b=S.billingStatus||{},os=S.organizerSettings||{};
  const connected=!!b.stripe_connect_account_id,ready=!!b.connect_charges_enabled;
  if($('#organizerLegalStatus'))$('#organizerLegalStatus').value=os.legal_status||'individual';
  if($('#organizerWhatsappPhone')&&document.activeElement!==$('#organizerWhatsappPhone'))$('#organizerWhatsappPhone').value=os.whatsapp_contact_phone||'';
  if($('#organizerWhatsappGroup')&&document.activeElement!==$('#organizerWhatsappGroup'))$('#organizerWhatsappGroup').value=os.whatsapp_group_url||'';
  if($('#organizerPaymentEligibility')){$('#organizerPaymentEligibility').textContent=os.external_payment_ready?'✅ Organisateur PRO • paiement en ligne autorisé':'👤 Particulier • paiement sur place uniquement';$('#organizerPaymentEligibility').style.background=os.external_payment_ready?'#dcfce7':'#eef2f7';const host=$('#organizerPaymentEligibility').parentElement?.parentElement;if(host&&os.external_payment_ready&&!host.querySelector('.pro-payment-warning')){const n=document.createElement('div');n.className='pro-payment-warning';n.innerHTML='<b>⚠️ Engagement organisateur PRO</b><div>Les inscriptions réalisées via SWÉ doivent être régularisées conformément aux conditions du complexe. Un impayé ou litige confirmé peut entraîner la suspension temporaire des fonctions de paiement jusqu’à régularisation. Les incidents Stripe sont traités selon les procédures Stripe applicables.</div>';host.appendChild(n);}}
  const extPay=$('#tourExternalPaymentRequired');if(extPay){extPay.disabled=!os.external_payment_ready;if(!os.external_payment_ready)extPay.checked=false;}
  const extNote=$('#tourExternalPaymentNote');if(extNote)extNote.textContent=os.external_payment_ready?'Stripe Connect est opérationnel : tu peux exiger le paiement en ligne des joueurs externes.':'Pour exiger un paiement externe : module Paiements actif + compte Stripe Connect complètement validé.';
  const toggle=$('#stripePaymentsToggle'),details=$('#stripeBillingDetails');
  if(toggle){ if(connected) toggle.checked=true; details?.classList.toggle('hidden',!toggle.checked); }
  const badge=$('#stripeStatusBadge');
  if(badge)badge.textContent=ready?'🟢 Paiements actifs':(connected?'⚠️ Configuration à terminer':'⚪ Non configuré');
  const incomplete=$('#stripeIncompleteWarning');if(incomplete)incomplete.classList.toggle('hidden',!(connected&&!ready));
  const homeWarn=$('#homeStripeWarning');if(homeWarn)homeWarn.classList.toggle('hidden',!(connected&&!ready));
  const plan=b.plan_code==='pro_dev'?'PRO • test':String(b.plan_code||'free').toUpperCase();
  $('#stripeBillingStatus').innerHTML='<div class="grid g2">'+
    '<div><span class="muted">Formule</span><div><b>'+esc(plan)+'</b></div></div>'+
    '<div><span class="muted">Compte organisateur</span><div><b>'+(connected?'Connecté':'À connecter')+'</b></div></div>'+
    '<div><span class="muted">Encaissements</span><div><b>'+(ready?'✅ Autorisés':(connected?'⚠️ À finaliser':'⏳ En attente'))+'</b></div></div>'+
    '<div><span class="muted">Virements</span><div><b>'+(b.connect_payouts_enabled?'✅ Autorisés':(connected?'⚠️ À finaliser':'⏳ En attente'))+'</b></div></div>'+
  '</div>';
  const btn=$('#stripeConnectBtn');if(btn){btn.textContent=connected&&!ready?'⚠️ Terminer la configuration Stripe':(connected?'🔗 Mettre à jour Stripe':'🔗 Activer les paiements Stripe'); if(connected&&!ready)btn.style.fontWeight='900';}
}
async function refreshStripeConnectStatus(showToast=true){
  if(!isAdmin()||!S.workspace)return;
  const btn=$('#stripeRefreshBtn');if(btn)btn.disabled=true;
  const {data,error}=await sb.functions.invoke('stripe-connect-status',{body:{workspace_id:S.workspace.id}});
  if(btn)btn.disabled=false;
  if(error||data?.error){if(showToast)toast(data?.error||error?.message||'Impossible de vérifier Stripe.');return}
  const r=await sb.rpc('get_workspace_billing_status',{p_workspace_id:S.workspace.id});
  if(!r.error){const b=Array.isArray(r.data)?r.data[0]:r.data;S.billingStatus=b||null;renderStripeBilling();}
  if(showToast)toast(data?.charges_enabled?'Stripe est prêt à encaisser ✅':'⚠️ Stripe n’est pas encore prêt : termine la configuration pour activer les paiements.');
}

document.addEventListener('click',(e)=>{
  if(e.target?.id==='homeStripeFinishBtn'){
    setTimeout(()=>$('#stripeBillingCard')?.scrollIntoView({behavior:(matchMedia('(pointer:coarse)').matches?'auto':'smooth'),block:'start'}),120);
  }
});
document.addEventListener('change',(e)=>{
  if(e.target?.id==='stripePaymentsToggle'){
    const details=$('#stripeBillingDetails');
    details?.classList.toggle('hidden',!e.target.checked);
    if(!e.target.checked && S.billingStatus?.stripe_connect_account_id){
      e.target.checked=true; details?.classList.remove('hidden');
      toast('Stripe est déjà relié à ce compte. Tu peux continuer ou mettre à jour la configuration.');
    }
  }
});
document.addEventListener('click',async(e)=>{
  if(e.target?.id==='stripeConnectBtn'){
    if(!isAdmin()||!S.workspace)return;
    const b=e.target;b.disabled=true;b.textContent='Ouverture de Stripe…';
    const {data,error}=await sb.functions.invoke('stripe-connect-onboarding',{body:{
      workspace_id:S.workspace.id,
      return_url:APP_URL+'?stripe=return',
      refresh_url:APP_URL+'?stripe=refresh'
    }});
    b.disabled=false;renderStripeBilling();
    if(error||data?.error)return toast(data?.error||error?.message||'Impossible d’ouvrir Stripe.');
    if(data?.url)location.href=data.url;
  }
  if(e.target?.id==='stripeRefreshBtn')await refreshStripeConnectStatus(true);
});

function renderPermissions(){
  const box=$('#permissionsList');if(!box)return;
  if(!isAdmin()){box.innerHTML='';return}
  if(!S.coorgs.length){box.innerHTML='<p class="muted">Aucun co-organisateur à paramétrer.</p>';return}
  box.innerHTML='<div class="player" style="margin-bottom:12px;background:#f7faff;border-color:#bfdbfe"><b>🔐 Autorisations des co-gestionnaires</b><div class="muted" style="margin-top:5px">Par défaut, un nouveau co-gestionnaire peut uniquement <b>voir la liste des joueurs et les évaluer</b>. Tu peux ensuite lui ajouter d’autres droits ici. Cet écran ne se rafraîchit plus automatiquement pendant tes modifications.</div></div>';
  const defs=[
    ['can_invite_coorganizers','Inviter des co-organisateurs','Peut créer et partager une invitation.'],
    ['can_enter_scores','Saisir les scores pendant les matchs','Peut modifier les scores et ajouter/annuler des buts pendant un tournoi en cours.'],
    ['can_add_members','Ajouter des membres','Peut ajouter de nouveaux joueurs à la liste.'],

    ['can_create_tournaments','Créer un nouveau tournoi','Peut créer un nouveau tournoi depuis l’onglet Tournois.'],
    ['can_view_players','Voir la liste des joueurs','Affiche l’onglet Joueurs et permet de consulter la liste et donner un avis de niveau.'],
    ['can_generate_teams','Générer des équipes','Peut lancer la génération automatique des équipes équilibrées sans voir les niveaux privés de l’administrateur.'],
    ['can_generate_team_codes','Générer les codes équipe','Peut générer, régénérer, activer ou désactiver le code équipe personnel d’un joueur.'],
    ['can_edit_player_personal_info','Modifier les informations personnelles des joueurs','Peut modifier le nom, le statut membre/guest, le rattachement Guest de… et le numéro de téléphone.']
  ];
  S.coorgs.forEach(c=>{
    const card=document.createElement('div');card.className='player';card.style.marginBottom='12px';
    card.innerHTML='<div class="row"><span style="flex:1"><b>'+esc(c.email||'Co-organisateur')+'</b><div class="muted">'+(c.active?'🟢 Actif':'⏸️ Suspendu')+'</div></span></div>';
    const linkBox=document.createElement('div');linkBox.style.cssText='margin-top:10px;padding:10px;border:1px solid #dbe7f5;border-radius:12px;background:#f7faff';
    const linkedSel=document.createElement('select');linkedSel.dataset.linkedPlayer='1';linkedSel.style.width='100%';
    linkedSel.innerHTML='<option value="">Aucun joueur rattaché</option>'+S.players.filter(p=>p.active&&p.is_group_member!==false).map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('');
    linkedSel.value=c.linked_player_id||'';
    if(c.linked_player_id) linkedSel.disabled=true;
    linkBox.innerHTML='<b>👤 Compte associé à un joueur</b><div class="muted small" style="margin:4px 0 7px">'+(c.linked_player_id?'🔒 Liaison définitive : ce membre utilise désormais le même ID SWÉ que le co-gestionnaire. Seul le Super Admin peut délier ce profil.':'Identifie le membre correspondant au co-gestionnaire. S’il possède déjà un ID SWÉ, ses statistiques seront automatiquement rattachées à cet ID.')+'</div>';
    linkBox.appendChild(linkedSel);card.appendChild(linkBox);
    const instructionBox=document.createElement('label');instructionBox.style.cssText='display:block;margin-top:10px;padding:10px;border:1px solid #d7e7df;border-radius:12px;background:#f7fbf8';
    instructionBox.innerHTML='<b>📣 Consigne personnalisée</b><div class="muted small" style="margin:4px 0 7px">Visible uniquement par ce co-gestionnaire lorsqu’il est connecté.</div><textarea data-personal-instructions maxlength="2000" rows="3" placeholder="Ex. Observe en priorité les nouveaux joueurs et vérifie les présences.">'+esc(c.personal_instructions||'')+'</textarea>';
    card.appendChild(instructionBox);
    defs.forEach(([key,label,help])=>{
      const row=document.createElement('label');row.className='row';row.style.justifyContent='flex-start';row.style.alignItems='flex-start';row.style.marginTop='10px';
      const cb=document.createElement('input');cb.type='checkbox';cb.style.width='auto';cb.checked=!!c[key];cb.dataset.perm=key;
      const txt=document.createElement('span');txt.style.flex='1';txt.innerHTML='<b>'+label+'</b><div class="muted">'+help+'</div>';
      row.append(cb,txt);card.appendChild(row);
    });
    const temp=document.createElement('div');temp.className='player';temp.style.marginTop='12px';temp.style.background='#fff8e8';
    const tempActive=c.temporary_admin_until&&new Date(c.temporary_admin_until).getTime()>Date.now();
    const localValue=c.temporary_admin_until?new Date(new Date(c.temporary_admin_until).getTime()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16):'';
    temp.innerHTML='<b>👑 Droits admin temporaires</b><div class="muted" style="margin:5px 0 8px">Donne temporairement les droits de gestion du tournoi : créer/terminer/supprimer un tournoi, gérer les présences, équipes et matchs. Les autorisations de sécurité restent réservées à l’administrateur principal.</div>'+
      '<div class="row"><input type="datetime-local" data-temp-admin-until value="'+esc(localValue)+'" style="flex:1"><button type="button" data-clear-temp>Retirer</button></div>'+
      '<div class="muted" style="margin-top:6px">'+(tempActive?'🟢 Actif jusqu’au '+new Date(c.temporary_admin_until).toLocaleString('fr-FR'):'Aucun droit admin temporaire actif')+'</div>';
    temp.querySelector('[data-clear-temp]').onclick=()=>{temp.querySelector('[data-temp-admin-until]').value='';};
    card.appendChild(temp);

    const save=document.createElement('button');save.className='primary';save.style.marginTop='12px';save.textContent='Enregistrer les autorisations';
    save.onclick=async()=>{
      const vals={};card.querySelectorAll('[data-perm]').forEach(cb=>vals[cb.dataset.perm]=cb.checked);
      const tempInput=card.querySelector('[data-temp-admin-until]');
      const tempUntil=tempInput&&tempInput.value?new Date(tempInput.value).toISOString():null;
      if(tempUntil&&new Date(tempUntil).getTime()<=Date.now())return toast('Choisis une date de fin future pour les droits admin temporaires.');
      save.disabled=true;
      const linkedPlayerId=card.querySelector('[data-linked-player]')?.value||null;
      const {error}=await sb.rpc('admin_save_coorganizer_settings',{
        p_workspace_id:S.workspace.id,p_user_id:c.user_id,
        p_can_invite:!!vals.can_invite_coorganizers,p_can_scores:!!vals.can_enter_scores,
        p_can_add:!!vals.can_add_members,p_can_delete:!!vals.can_delete_members,
        p_can_create_tournaments:!!vals.can_create_tournaments,
        p_can_view_players:!!vals.can_view_players,
        p_can_generate_teams:!!vals.can_generate_teams,
        p_can_generate_team_codes:!!vals.can_generate_team_codes,
        p_can_edit_player_personal_info:!!vals.can_edit_player_personal_info,
        p_linked_player_id:linkedPlayerId,
        p_temporary_admin_until:tempUntil,
        p_personal_instructions:card.querySelector('[data-personal-instructions]')?.value.trim()||null
      });
      if(error){save.disabled=false;return toast(error.message);}
      Object.assign(c,vals,{linked_player_id:linkedPlayerId,temporary_admin_until:tempUntil,personal_instructions:card.querySelector('[data-personal-instructions]')?.value.trim()||null});
      // Relit la configuration via la même source RPC que celle utilisée au chargement.
      // Cela évite les états incohérents liés à une lecture RLS différente de l'écriture RPC.
      try{
        const {data:freshList,error:freshError}=await sb.rpc('admin_get_coorganizer_permissions',{p_workspace_id:S.workspace.id});
        if(!freshError){
          const fresh=(Array.isArray(freshList)?freshList:[]).find(x=>x.user_id===c.user_id);
          if(fresh)Object.assign(c,fresh);
        }
      }catch(e){console.warn('permission verification',e)}
      save.disabled=false;
      save.textContent='✓ Enregistré';
      toast('Autorisations enregistrées ✅');
      setTimeout(()=>{if(save.isConnected)save.textContent='Enregistrer les autorisations';},1200);
    };
    card.appendChild(save);box.appendChild(card);
  });
}
function renderAll(){
  previewRoster39().catch(console.warn);
  syncTournamentPlayerCapControl();
  renderHostWelcome();
  renderHome();
  renderRegisteredPlayersAdmin().catch(e=>console.error('registered players',e));
  renderPlayers();
  renderPlayerDirectoryCard();renderAdminPlayerRequests();
  renderMyPlayerHub();
  renderPermissions();
  renderStripeBilling();
  renderTournaments();
  renderTeams();
  renderMatches();
  if($('#view-league.active'))renderLeague().catch(e=>console.error('league',e));
  applyPermissions();
  renderAccess();
  if($('#publicLink')&&S.workspace?.public_token)$('#publicLink').value=APP_URL+'?public='+S.workspace.public_token; // lien public général de consultation ; les inscriptions utilisent registrationLink(t)
  if($('#view-ranking.active'))renderRanking().catch(e=>console.error('ranking',e));
  if($('#view-tournaments.active'))renderSeasonScorerSummary().catch(e=>console.error('season ranking',e));
}

async function renderRegisteredPlayersAdmin(){
  const card=$('#registeredPlayersAdminCard');if(!card)return;
  const t=currentTour();
  card.classList.toggle('hidden',!t);
  if(!t)return;
  const label=$('#registeredPlayersCompetitionLabel');
  if(label)label.textContent=(t.format==='league'?'Swé de Ligue : ':'Tournoi : ')+(t.name||t.tournament_date)+' • '+t.tournament_date;
  const {data,error}=await sb.rpc('get_registered_players_for_tournament',{p_tournament_id:t.id});
  const box=$('#registeredPlayersAdminList'),sel=$('#manualRegisteredPlayerSelect');
  if(error){box.innerHTML='<p class="muted">'+esc(error.message)+'</p>';return}
  const rows=Array.isArray(data)?data:[];
  const registeredIds=new Set(rows.filter(r=>r.present).map(r=>r.player_id));
  const available=(S.players||[]).filter(p=>p.active&&p.is_group_member!==false&&!registeredIds.has(p.id)).sort((a,b)=>a.name.localeCompare(b.name));
  if(sel)sel.innerHTML='<option value="">Ajouter un membre inscrit manuellement</option>'+available.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('');
  if(!rows.length){box.innerHTML='<p class="muted">Aucun joueur inscrit pour le moment.</p>';return}
  box.innerHTML='';
  rows.filter(r=>r.present).forEach((r,i)=>{
    const pl=(S.players||[]).find(p=>String(p.id)===String(r.player_id));
    const d=document.createElement('div');d.className='player row';d.style.marginBottom='8px';
    d.innerHTML='<b style="min-width:28px">'+(i+1)+'.</b>'+rosterPhoto39(pl)+'<span style="flex:1">'+esc(r.player_name)+adminTag39(pl,t.id,isPlannedParticipation88(t,r))+(r.is_group_member===false?' <span class="guest-badge">Guest</span>':'')+'</span><span class="guest-badge">'+(r.registration_status==='waitlist'?'En attente':r.is_substitute?'Remplaçant':'Confirmé')+'</span>';
    const remove=document.createElement('button');remove.className='danger';remove.textContent='Retirer';remove.onclick=async()=>{
      if(!confirm('Retirer '+r.player_name+' de cette inscription ?'))return;
      const {error}=await sb.rpc('remove_registered_member_from_tournament',{p_tournament_id:t.id,p_player_id:r.player_id});
      if(error)return toast(error.message);
      if(t.format!=='league'&&S.teams.length){
        try{await syncTournamentSubstitutes(t.id)}catch(syncError){return toast(syncError.message)}
      }
      await loadTournament();renderRegisteredPlayersAdmin();renderHome();toast('Inscription retirée.');
    };
    d.appendChild(remove);box.appendChild(d);
  });
}

function renderHomeCoorgVotes(){
  const card=$('#homeCoorgVotesCard');
  const box=$('#homeCoorgVotes');
  if(!card||!box)return;
  const show=isAdmin();
  card.classList.toggle('hidden',!show);
  if(!show)return;
  const active=(S.coorgs||[]).filter(c=>c.active!==false);
  if(!active.length){
    box.innerHTML='<div class="muted">Aucun co-gestionnaire actif pour le moment.</div>';
    return;
  }
  const reviews=Array.isArray(S.skillReviews)?S.skillReviews:[];
  const rows=active.map(c=>{
    const linked=(S.players||[]).find(p=>String(p.id)===String(c.linked_player_id));
    const label=linked?.name||((c.email||'Co-gestionnaire').split('@')[0]);
    const mine=reviews.filter(r=>String(r.evaluator_user_id)===String(c.user_id)&&r.player_id);
    const votedIds=[...new Set(mine.map(r=>String(r.player_id)))];
    const votedPlayers=votedIds.map(id=>(S.players||[]).find(p=>String(p.id)===id)).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
    const max=Math.max(0,(S.players||[]).filter(p=>p.active&&p.is_group_member!==false&&String(p.id)!==String(c.linked_player_id||'')).length);
    return {userId:c.user_id,label,email:c.email||'',voted:votedIds.length,max,votedPlayers};
  }).sort((a,b)=>b.voted-a.voted||a.label.localeCompare(b.label,'fr'));
  box.innerHTML='<div style="display:grid;gap:8px">'+rows.map((r,i)=>{
    const pct=r.max?Math.min(100,Math.round(r.voted/r.max*100)):0;
    const detailsId='coorgVotesDetails'+i;
    const detailHtml=r.votedPlayers.length?r.votedPlayers.map(p=>'<span class="guest-badge" style="margin:3px 5px 3px 0;display:inline-block">'+esc(p.name)+'</span>').join(''):'<span class="muted">Aucun joueur évalué.</span>';
    return '<div class="player" style="padding:10px 12px">'+
      '<div class="row" style="justify-content:space-between;align-items:center;gap:10px">'+
        '<div style="min-width:0"><b>'+esc(r.label)+'</b>'+(r.email&&r.email.split('@')[0]!==r.label?'<div class="muted" style="font-size:12px">'+esc(r.email)+'</div>':'')+'</div>'+
        '<div style="text-align:right;white-space:nowrap"><b style="font-size:18px">'+r.voted+'</b><span class="muted"> vote'+(r.voted>1?'s':'')+'</span><div class="muted" style="font-size:12px">sur '+r.max+' joueur'+(r.max>1?'s':'')+'</div></div>'+
      '</div>'+
      '<div style="height:6px;background:#e8ecea;border-radius:999px;overflow:hidden;margin-top:8px"><div style="height:100%;width:'+pct+'%;background:#b38b2e;border-radius:999px"></div></div>'+
      '<button class="secondary" type="button" style="margin-top:8px;padding:7px 10px" data-toggle-coorg-votes="'+detailsId+'">👁️ Voir les joueurs notés ('+r.voted+')</button>'+
      '<div id="'+detailsId+'" class="hidden" style="margin-top:8px;padding-top:8px;border-top:1px solid #e8ecea"><div class="muted" style="font-size:12px;margin-bottom:5px">Joueurs évalués par '+esc(r.label)+' :</div>'+detailHtml+'</div>'+
    '</div>';
  }).join('')+'</div>';
  box.querySelectorAll('[data-toggle-coorg-votes]').forEach(btn=>btn.addEventListener('click',()=>{
    const target=document.getElementById(btn.dataset.toggleCoorgVotes);
    if(!target)return;
    const opening=target.classList.contains('hidden');
    target.classList.toggle('hidden',!opening);
    const count=(target.querySelectorAll('.guest-badge')||[]).length;
    btn.textContent=opening?'🙈 Masquer la liste':'👁️ Voir les joueurs notés ('+count+')';
  }));
}


function coorgUnitCents(period){
  return period==='year'?1990:199;
}
function coorgBillingPeriod(){
  return $('#homeCoorgBillingPeriod')?.value==='year'?'year':'month';
}
function euroCents(c){return (Number(c||0)/100).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €'}
function refreshCoorgPurchasePrice(){
  const input=$('#homeCoorgQty');
  let q=Math.max(1,Math.min(100,Math.floor(Number(input?.value||1))||1));if(input)input.value=q;
  const period=coorgBillingPeriod(),unit=coorgUnitCents(period),total=unit*q;
  const suffix=period==='year'?'/an':'/mois';
  const periodLabel=period==='year'?'par an':'par mois';
  const frequencyLabel=period==='year'?'facturation annuelle':'facturation mensuelle';
  const u=$('#homeCoorgUnitPrice');if(u)u.textContent='Tarif unitaire : 1 accès équipe à '+euroCents(unit)+' '+periodLabel;
  const label=$('#homeCoorgTotalLabel');if(label)label.textContent=period==='year'?'Total annuel':'Total mensuel';
  const t=$('#homeCoorgTotal');if(t)t.innerHTML='<b>'+euroCents(total)+suffix+'</b><div class="muted">'+q+' accès × '+euroCents(unit)+' • '+frequencyLabel+'</div>';
  const b=$('#homeBuyCoorg');if(b&&!S.coorgCheckoutPending)b.innerHTML='💳 Ajouter '+q+' accès équipe — '+euroCents(total)+suffix+' <span>→</span>';

}
async function confirmCoorgCheckoutFromUrl(){
  const p=new URLSearchParams(location.search);
  if(p.get('coorg')!=='success'||!S.session||!S.workspace||!isAdmin()||S.coorgPurchaseConfirming)return;
  S.coorgPurchaseConfirming=true;
  try{
    // V41: the browser never activates paid rights. Stripe webhook is the only authority.
    toast('Paiement reçu ✅ Activation sécurisée en cours…');
    for(let i=0;i<3;i++){
      if(i) await new Promise(r=>setTimeout(r,1500));
      await loadAll();
    }
    const u=new URL(location.href);u.searchParams.delete('coorg');u.searchParams.delete('coorg_session_id');history.replaceState({},'',u.toString());
    toast('Option équipe synchronisée avec Stripe ✅');
  }catch(err){
    console.warn(err);
    toast('Paiement reçu. Stripe finalise l’activation automatiquement.');
  }finally{S.coorgPurchaseConfirming=false;}
}
function renderEcosystemCommercial(){
  const ecosystemCard=$('#homeEcosystemCard');
  if(ecosystemCard) ecosystemCard.classList.toggle('hidden',!isAdmin());
  const purchaseCard=$('#homeCoorgOfferCard');
  if(purchaseCard&&!isAdmin())purchaseCard.classList.add('hidden');
  if(!isAdmin()) return;
  const c=S.commercialAccess||{};
  const a=S.organizerAccess||{};
  const trialActive=!!a.trial_active&&!c.special_access_enabled;
  const hasLockedModules=['player_ratings_enabled','third_half_enabled','tournaments_enabled'].some(key=>!S.workspaceFeatures[key]);
  for(const id of ['#homeCoorgOfferCard','#homeModulesDisclosure']){const section=$(id);if(section&&section.dataset.workspace!==String(S.workspace?.id||'')){section.open=false;section.dataset.workspace=String(S.workspace?.id||'');}}
  const badge=$('#homePlanBadge');if(badge)badge.textContent=trialActive?('ESSAI • '+Number(a.days_remaining||0)+' J'):(c.special_access_enabled?'ACCÈS SPÉCIAL • ':'')+String(c.subscription_plan||'free').toUpperCase();
  const special=$('#homeSpecialAccessNotice');if(special){special.classList.toggle('hidden',!c.special_access_enabled);special.innerHTML=c.special_access_enabled?'<div class="player" style="background:#ecfdf3;border-color:#86d6a3"><b>🎁 Autorisation spéciale SWÉ active</b><div class="muted" style="margin-top:4px">Tous les modules sont débloqués pour faire découvrir la solution, sans modifier ton abonnement commercial.</div></div>':'';}
  const trialNotice=$('#homeTrialPricingNotice');
  const coorgOffer=$('#homeCoorgOfferCard');
  const upgradeCard=$('#homeUpgradeCard');
  if(trialNotice){
    trialNotice.classList.toggle('hidden',!trialActive);
    trialNotice.innerHTML=trialActive?'<div class="home-trial-strip"><b>🎁 Offre découverte · '+Number(a.days_remaining||0)+' jour'+(Number(a.days_remaining||0)>1?'s':'')+' restant'+(Number(a.days_remaining||0)>1?'s':'')+'</b><span>Retrouve le statut de chaque option dans « Voir nos modules ».</span><details><summary>Gérer mon essai</summary><button type="button" id="endTrialToPay" class="secondary">Arrêter mon essai et voir les offres payantes</button></details></div>':'';
  }
  if(coorgOffer)coorgOffer.classList.toggle('hidden',trialActive);
  if(upgradeCard)upgradeCard.classList.toggle('hidden',!hasLockedModules);
  const paint=(id,on)=>{const el=$(id);if(!el)return;el.dataset.moduleState=on?(trialActive?'trial':'active'):'locked';let st=el.querySelector('[data-module-status]');if(!st){st=document.createElement('div');st.dataset.moduleStatus='1';el.appendChild(st);}st.className='home-module-status';st.textContent=on?(trialActive?'🎁 Offert pendant l’essai':'✓ Module actif'):'＋ À débloquer';};
  paint('#ecoRatingsModule',!!S.workspaceFeatures.player_ratings_enabled);paint('#ecoThirdHalfModule',!!S.workspaceFeatures.third_half_enabled);paint('#ecoTournamentModule',!!S.workspaceFeatures.tournaments_enabled);
  const up=$('#homeRequestUpgrade');if(up){up.textContent=c.upgrade_requested_at?'⏳ Demande envoyée':'Demander une activation';up.disabled=!!c.upgrade_requested_at;}
  refreshCoorgPurchasePrice();
}


function refreshOrganizerActionCenter(){
  const center=document.getElementById('homeActionCenter');
  if(!center)return;
  const identity=document.getElementById('homeIdentityRequestsCard');
  const requests=document.getElementById('sweOrganizerRequests');
  const hasIdentity=!!identity&&!identity.classList.contains('hidden');
  const hasRequests=!!requests&&requests.querySelectorAll('.swe-organizer-request').length>0;
  const empty=document.getElementById('homeActionsEmpty');
  if(empty)empty.hidden=hasIdentity||hasRequests;
}
window.SWERefreshHomeActionCenter=refreshOrganizerActionCenter;
function renderHomeNextTournament(){
  const target=document.getElementById('homeNextTournamentContent');
  if(!target||!isAdmin())return;
  const today=new Date();
  const localDate=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
  const tournaments=(S.tournaments||[])
    .filter(t=>t.format!=='league'&&t.status!=='finished'&&String(t.tournament_date||'')>=localDate)
    .sort((a,b)=>String(a.tournament_date||'').localeCompare(String(b.tournament_date||'')));
  const next=tournaments[0];
  if(!next){
    target.innerHTML='<p class="muted">Aucun tournoi à venir pour le moment.</p><button type="button" class="primary" data-go="tournaments">📅 Préparer un tournoi</button>';
    return;
  }
  const date=next.tournament_date?new Date(next.tournament_date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}):'Date à définir';
  const status=next.status==='draft'?'En préparation':next.status==='open'?'Inscriptions ouvertes':'Tournoi à venir';
  target.innerHTML='<div class="swe-next-tour-name">'+esc(next.name||'Tournoi SWÉ')+'</div>'+
    '<p class="muted">'+esc(date)+' · '+esc(status)+'</p>'+
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="primary" data-go="tournaments">Gérer le tournoi</button>'+
    '<button type="button" data-go="teams">Voir les équipes</button></div>';
}
function createAdminPhotoEditor(form){
  const choose=form.querySelector('#adminPhotoChoose');
  const fileInput=form.querySelector('#adminPhotoFile');
  const actions=form.querySelector('#adminPhotoActions');
  const preview=form.querySelector('#adminPhotoPreview');
  const status=form.querySelector('#adminPhotoStatus');
  const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
  let context='',draft=null,saving=false;

  function currentContext(){
    return isAdmin()&&S.session?.user ? S.session.user.id+'/'+S.workspace.id : '';
  }
  function showPhoto(src){
    if(preview.dataset.src===src)return;
    preview.replaceChildren();
    preview.dataset.src=src;
    if(src){
      const img=document.createElement('img');
      img.alt='';
      img.src=src;
      preview.append(img);
    }
  }
  function discard(){
    if(draft)URL.revokeObjectURL(draft.preview);
    draft=null;
    fileInput.value='';
    actions.hidden=true;
  }
  function render(){
    const next=currentContext();
    if(context!==next){
      discard();
      context=next;
      saving=false;
      status.textContent='';
    }
    form.hidden=!context;
    if(!context){showPhoto('');return}
    const linked=S.players.find(p=>p.id===S.myLinkedPlayerId);
    showPhoto(draft?.preview || S.onboardingStatus?.avatar_url || S.playerDashboard?.profile?.avatar_url || linked?.avatar_url || '');
    choose.disabled=saving;
    for(const button of actions.querySelectorAll('button'))button.disabled=saving;
  }
  choose.onclick=()=>fileInput.click();
  fileInput.onchange=()=>{
    const file=fileInput.files[0];
    if(!file || saving || !context || context!==currentContext())return;
    discard();
    if(!extensions[file.type] || !file.size || file.size>5*1024*1024){
      status.textContent='Choisis une image JPG, PNG ou WebP de 5 Mo maximum.';
    }else{
      draft={file,preview:URL.createObjectURL(file),name:crypto.randomUUID()+'.'+extensions[file.type],uploaded:false};
      actions.hidden=false;
      status.textContent='Aperçu de ta nouvelle photo.';
    }
    render();
  };
  form.querySelector('#adminPhotoCancel').onclick=()=>{
    discard();
    status.textContent='';
    render();
    choose.focus();
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(saving || !draft || !context || context!==currentContext())return;
    const selection=draft, userId=S.session.user.id,workspaceId=S.workspace.id;
    saving=true;
    status.textContent='Enregistrement en cours…';
    render();
    try{
      if(!selection.uploaded){
        const path=userId+'/'+selection.name;
        const upload=await sb.storage.from('player-avatars').upload(path,selection.file,{contentType:selection.file.type,upsert:true});
        if(upload.error)throw upload.error;
        selection.uploaded=true;
      }
      if(draft!==selection || context!==currentContext())return;
      const result=await sb.rpc('save_my_admin_profile_photo',{p_workspace_id:workspaceId,p_filename:selection.name});
      if(result.error)throw result.error;
      if(draft!==selection || context!==currentContext())return;
      S.onboardingStatus={...S.onboardingStatus,avatar_url:result.data};
      if(S.playerDashboard?.profile)S.playerDashboard.profile.avatar_url=result.data;
      const linked=S.players.find(p=>p.id===S.myLinkedPlayerId);
      if(linked)linked.avatar_url=result.data;
      discard();
      status.textContent='Ta photo de profil a été enregistrée.';
      document.dispatchEvent(new CustomEvent('swe:player-profile-updated'));
    }catch(error){
      if(draft===selection && context===currentContext())status.textContent='Enregistrement impossible. '+(error.message || 'Réessaie dans un instant.');
    }finally{
      if(context===userId+'/'+workspaceId && currentContext()===context){
        saving=false;
        render();
        if(!draft)choose.focus();
      }
    }
  };
  return render;
}

let renderAdminProfilePhoto;
function renderHome(){
  const photoForm=document.getElementById('adminProfilePhoto');
  if(photoForm){
    renderAdminProfilePhoto ??= createAdminPhotoEditor(photoForm);
    renderAdminProfilePhoto();
  }
  if(isAdmin()){
    renderHomeNextTournament();
    const center=document.getElementById('homeActionCenter');
    const identity=document.getElementById('homeIdentityRequestsCard');
    if(center&&identity&&identity.parentElement!==center)center.append(identity);
    const quick=document.querySelector('#view-home .swe-home-shortcuts-card');
    if(center&&quick&&quick.previousElementSibling!==center)center.after(quick);
    const notes=document.getElementById('homeCoorgVotesCard'),playersView=document.getElementById('view-players');
    if(notes&&playersView&&notes.parentElement!==playersView)playersView.append(notes);
  }
  renderEcosystemCommercial();
  renderCoorgOrganizerCta();
  setTimeout(confirmCoorgCheckoutFromUrl,0);
  const ongoingTournaments=S.tournaments.filter(x=>x.format!=='league'&&x.status!=='finished').length;
  const ongoingLeagues=S.leagues.filter(x=>x.status!=='finished').length;
  const groupMembers=S.players.filter(x=>x.active&&x.is_group_member!==false).length;
  const allowedCoorg=Number(S.workspaceFeatures.max_coorganizers||0);
  const activeCoorg=Number(S.coorgCount||0);
  const wsStats=$('#homeWorkspaceStats');
  if(wsStats){
    wsStats.innerHTML=
      '<div class="home-kpi blue"><b>'+ongoingTournaments+'</b><div class="muted">⚽ tournoi'+(ongoingTournaments>1?'s':'')+' en cours</div></div>'+
      '<div class="home-kpi green"><b>'+ongoingLeagues+'</b><div class="muted">🏁 ligue'+(ongoingLeagues>1?'s':'')+' en cours</div></div>'+
      '<div class="home-kpi orange"><b>'+groupMembers+'</b><div class="muted">👥 membre'+(groupMembers>1?'s':'')+' dans le groupe</div></div>'+
      (isAdmin()?'<div class="home-kpi violet"><b>'+activeCoorg+' / '+allowedCoorg+'</b><div class="muted">🤝 co-gestionnaire'+(allowedCoorg>1?'s':'')+' autorisé'+(allowedCoorg>1?'s':'')+'</div></div>':'');
  }
  const quotaBox=$('#homeCoorgQuotaRequest');
  if(quotaBox){
    quotaBox.innerHTML='';
    if(isAdmin()) quotaBox.innerHTML='<div class="muted" style="font-size:12px">🤝 Capacité actuelle : <b>'+activeCoorg+' / '+allowedCoorg+'</b>. Pour ajouter des accès, utilise la section <b>Mon abonnement & options SWÉ</b>.</div>';
  }
  renderHomeCoorgVotes();
  const identityCard=$('#homeIdentityRequestsCard'),identityBox=$('#homeIdentityRequests');
  if(identityCard&&identityBox){
    const rows=isAdmin()?(S.identityLinkRequests||[]):[];
    identityCard.classList.toggle('hidden',!rows.length);
    identityBox.innerHTML=rows.map(r=>'<div class="player identity-link-request"><div><b>'+esc(r.player_name)+'</b><div class="muted">Compte demandé : '+esc(r.display_name)+' • '+esc(r.public_player_id)+'</div></div><div class="row"><button class="primary" data-identity-approve="'+esc(r.request_id)+'">✓ Confirmer</button><button data-identity-reject="'+esc(r.request_id)+'">Refuser</button></div></div>').join('');
  }
  if(isAdmin())refreshOrganizerActionCenter();
}

document.addEventListener('change',e=>{if(e.target?.id==='saWorkspaceFilter')renderSuperAdminWorkspaces();});
document.addEventListener('click',async e=>{
  const identityDecision=e.target?.closest?.('[data-identity-approve],[data-identity-reject]');
  if(identityDecision){
    if(!isAdmin())return toast('Réservé à l’administrateur.');
    const id=identityDecision.dataset.identityApprove||identityDecision.dataset.identityReject;
    const approve=!!identityDecision.dataset.identityApprove;
    if(!confirm(approve?'Confirmer que ce compte appartient bien à ce joueur ?':'Refuser ce rattachement ?'))return;
    identityDecision.disabled=true;const {error}=await sb.rpc('admin_decide_identity_link_request',{p_request_id:id,p_approve:approve,p_note:approve?'Validation mission Glacière':'Rattachement refusé par l’administrateur'});identityDecision.disabled=false;
    if(error)return toast(error.message);await loadAll();renderHome();toast(approve?'Profil rattaché ✅':'Demande refusée.');return;
  }
  if(e.target?.id==='homeRequestMoreCoorg'){
    const n=Number($('#homeRequestedCoorgLimit')?.value||0);
    const current=Number(S.workspaceFeatures.max_coorganizers||0);
    if(!Number.isFinite(n)||n<=current)return toast('Choisis une limite supérieure à '+current+'.');
    const b=e.target;b.disabled=true;
    const {data,error}=await sb.rpc('request_more_coorganizers',{p_workspace_id:S.workspace.id,p_requested_limit:n});
    b.disabled=false;if(error)return toast(error.message);
    S.coorgQuotaRequest=data||null;renderHome();toast('Demande envoyée au Super Admin ✅');
    return;
  }
  if(e.target?.id==='refreshRegisteredPlayers')await renderRegisteredPlayersAdmin();
  if(e.target?.id==='manualRegisterPlayer'){
    const t=currentTour();const pid=$('#manualRegisteredPlayerSelect')?.value;
    if(!t)return toast('Aucune compétition sélectionnée.');
    if(!pid)return toast('Choisis un membre du groupe.');
    const b=e.target;b.disabled=true;
    const {data,error}=await sb.rpc('add_registered_member_to_tournament',{p_tournament_id:t.id,p_player_id:pid});
    b.disabled=false;if(error)return toast(error.message);
    if(t.format!=='league'&&S.teams.length){
      try{await syncTournamentSubstitutes(t.id)}catch(syncError){return toast(syncError.message)}
    }
    await loadTournament();renderRegisteredPlayersAdmin();renderHome();
    const fresh=S.tPlayers.find(tp=>String(tp.player_id)===String(pid));
    toast(data==='waitlist'||fresh?.is_substitute?'Joueur ajouté comme remplaçant 🟠':'Joueur ajouté aux inscrits ✅');
  }
  if(e.target?.id==='managerAddGuest'){
    const t=currentTour(),name=$('#managerGuestName')?.value.trim();
    if(!t)return toast('Aucune compétition sélectionnée.');
    if(!name)return toast('Indique le nom de l’invité.');
    const b=e.target;b.disabled=true;
    const {data,error}=await sb.rpc('manager_register_tournament_guest',{p_tournament_id:t.id,p_guest_name:name});
    b.disabled=false;if(error)return toast(error.message);
    $('#managerGuestName').value='';
    if(t.format!=='league'&&S.teams.length){
      try{await syncTournamentSubstitutes(t.id)}catch(syncError){return toast(syncError.message)}
    }
    await loadTournament();renderRegisteredPlayersAdmin();renderHome();renderTeams();
    const fresh=S.tPlayers.find(tp=>String(tp.player_id)===String(data?.player_id));
    toast(data?.status==='waitlist'||fresh?.is_substitute?'Invité ajouté comme remplaçant 🟠':'Invité ajouté ✅');
  }
});


function closeCoorgOptionsManager(){document.querySelector('.swe-option-modal-backdrop')?.remove();}
function coorgSubPeriodEnd(ts){
  if(!ts)return '';
  try{return new Date(Number(ts)*1000).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric'});}catch(_){return ''}
}
async function openCoorgOptionsManager(){
  closeCoorgOptionsManager();
  const trigger=$('#homeCancelCoorg');
  if(trigger){trigger.disabled=true;trigger.textContent='Chargement des options…';}
  const {data,error}=await sb.functions.invoke('stripe-cancel-coorganizer-subscription',{body:{workspace_id:S.workspace.id,action:'list'}});
  if(trigger){trigger.disabled=false;trigger.textContent='Gérer / résilier mes options équipe';}
  if(error||data?.error)return toast(data?.error||error?.message||'Impossible de charger tes options.');
  const subs=Array.isArray(data?.subscriptions)?data.subscriptions:[];
  const overlay=document.createElement('div');overlay.className='swe-option-modal-backdrop';
  overlay.innerHTML='<div class="swe-option-modal" role="dialog" aria-modal="true" aria-labelledby="coorgOptionsTitle">'+
    '<div class="swe-option-modal-head"><div><h3 id="coorgOptionsTitle">⚙️ Gérer mes options équipe</h3><p>Sélectionne uniquement les options que tu souhaites arrêter. Les autres restent actives.</p></div><button type="button" class="swe-option-modal-close" aria-label="Fermer">×</button></div>'+
    '<div class="swe-option-modal-body">'+
      (subs.length?'<div class="swe-option-list">'+subs.map((x,i)=>{
        const annual=x.interval==='year',qty=Math.max(0,Number(x.quantity||0)),unit=Number(x.unit_amount_cents||0),total=qty*unit;
        const end=coorgSubPeriodEnd(x.current_period_end);
        const state=x.cancel_at_period_end?'Renouvellement déjà arrêté':(annual?'Annuel':'Mensuel');
        return '<label class="swe-option-row"><input type="checkbox" data-cancel-sub="'+esc(x.subscription_id)+'" '+(x.cancel_at_period_end?'disabled':'')+'><div><div class="swe-option-row-title">'+qty+' accès équipe'+(qty>1?'s':'')+' · '+state+'</div><div class="swe-option-row-meta">'+(annual?'Facturation annuelle':'Facturation mensuelle')+(annual&&end?' · actif jusqu’au '+esc(end):'')+(x.cancel_at_period_end?' · aucune action nécessaire':'')+'</div></div><div class="swe-option-row-price">'+euroCents(total)+'<small>'+(annual?'/ an':'/ mois')+'</small></div></label>';
      }).join('')+'</div>':'<div class="swe-option-modal-empty"><b>Aucune option équipe payante active.</b><div class="muted" style="margin-top:5px">Les accès inclus ou offerts dans ton espace SWÉ ne sont pas concernés.</div></div>')+
      '<div class="swe-option-modal-note"><b>À savoir :</b> une option mensuelle sélectionnée est arrêtée immédiatement. Pour une option annuelle, seul le renouvellement est arrêté : les accès restent actifs jusqu’à la fin de la période déjà payée.</div>'+
    '</div><div class="swe-option-modal-actions"><button type="button" class="secondary" data-close-options>Fermer</button><button type="button" class="primary swe-option-cancel-confirm" data-confirm-options disabled>Résilier la sélection</button></div></div>';
  document.body.appendChild(overlay);
  const update=()=>{const n=overlay.querySelectorAll('[data-cancel-sub]:checked').length;const b=overlay.querySelector('[data-confirm-options]');if(b){b.disabled=n===0;b.textContent=n?'Résilier '+n+' option'+(n>1?'s':''):'Résilier la sélection';}};
  overlay.querySelectorAll('[data-cancel-sub]').forEach(x=>x.addEventListener('change',update));
  overlay.querySelector('.swe-option-modal-close')?.addEventListener('click',closeCoorgOptionsManager);
  overlay.querySelector('[data-close-options]')?.addEventListener('click',closeCoorgOptionsManager);
  overlay.addEventListener('click',ev=>{if(ev.target===overlay)closeCoorgOptionsManager();});
  overlay.querySelector('[data-confirm-options]')?.addEventListener('click',async ev=>{
    const ids=[...overlay.querySelectorAll('[data-cancel-sub]:checked')].map(x=>x.dataset.cancelSub).filter(Boolean);
    if(!ids.length)return;
    const annualSelected=subs.some(x=>ids.includes(x.subscription_id)&&x.interval==='year');
    const msg='Confirmer la résiliation de '+ids.length+' option'+(ids.length>1?'s':'')+' sélectionnée'+(ids.length>1?'s':'')+' ?'+(annualSelected?'\\n\\nLes options annuelles resteront actives jusqu’à la fin de leur période déjà payée.':'');
    if(!confirm(msg))return;
    const b=ev.currentTarget;b.disabled=true;b.textContent='Résiliation en cours…';
    const {data:cancelData,error:cancelError}=await sb.functions.invoke('stripe-cancel-coorganizer-subscription',{body:{workspace_id:S.workspace.id,action:'cancel',subscription_ids:ids}});
    if(cancelError||cancelData?.error){b.disabled=false;update();return toast(cancelData?.error||cancelError?.message||'Impossible de résilier la sélection.');}
    closeCoorgOptionsManager();
    await loadAll();renderHome();
    toast(cancelData?.message||'Résiliation enregistrée ✅');
  });
}

document.addEventListener('change',e=>{if(e.target?.id==='saWorkspaceFilter')renderSuperAdminWorkspaces();});
document.addEventListener('click',async e=>{
  const stepBtn=e.target?.closest?.('[data-coorg-step]');
  if(stepBtn){const input=$('#homeCoorgQty');if(input){input.value=Math.max(1,Math.min(100,Math.floor(Number(input.value||1))+Number(stepBtn.dataset.coorgStep||0)));refreshCoorgPurchasePrice();}return;}
  const billingBtn=e.target?.closest?.('[data-coorg-billing]');
  if(billingBtn){
    const period=billingBtn.dataset.coorgBilling==='year'?'year':'month';
    const hidden=$('#homeCoorgBillingPeriod');if(hidden)hidden.value=period;
    document.querySelectorAll('[data-coorg-billing]').forEach(btn=>{const active=btn===billingBtn;btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',active?'true':'false');});
    refreshCoorgPurchasePrice();
    return;
  }
  if(e.target?.id==='homeCancelCoorg'){
    if(!isAdmin())return toast('Réservé à l’administrateur.');
    await openCoorgOptionsManager();
    return;
  }
  const purchaseButton=e.target?.closest?.('#homeBuyCoorg');
  if(purchaseButton){
    if(!isAdmin())return toast('Réservé à l’administrateur.');
    if(S.coorgCheckoutPending)return;
    const qty=Math.max(1,Math.min(100,Math.floor(Number($('#homeCoorgQty')?.value||1))||1));
    const billingPeriod=coorgBillingPeriod(),workspaceId=S.workspace.id;
    const key=[workspaceId,qty,billingPeriod].join(':');
    if(S.coorgCheckoutRequest?.key!==key)S.coorgCheckoutRequest={key,id:crypto.randomUUID()};
    S.coorgCheckoutPending=true;purchaseButton.disabled=true;purchaseButton.textContent='Ouverture du paiement…';
    try{
      const {data,error}=await sb.functions.invoke('stripe-create-coorganizer-checkout',{body:{workspace_id:workspaceId,quantity:qty,billing_period:billingPeriod,request_id:S.coorgCheckoutRequest.id}});
      if(error){let detail;try{detail=await error.context?.json()}catch(_){}throw new Error(detail?.error||'Le paiement ne peut pas être ouvert. Réessaie dans un instant.');}
      if(data?.error)throw new Error(data.error);
      if(!data?.url)throw new Error('Lien de paiement indisponible.');
      location.href=data.url;
    }catch(error){toast(error.message||'Impossible d’ouvrir le paiement.');}
    finally{S.coorgCheckoutPending=false;purchaseButton.disabled=false;refreshCoorgPurchasePrice();}
    return;
  }
  if(e.target?.id==='endTrialToPay'){
    if(!isAdmin())return toast('Réservé à l’administrateur.');
    if(!confirm('Mettre fin maintenant à ton essai gratuit ?\n\nLes fonctions organisateur premium ne seront plus accessibles tant qu’aucun abonnement n’est actif. Tu pourras alors consulter les offres et tarifs. Cette action est immédiate.'))return;
    const b=e.target;b.disabled=true;b.textContent='Fin de l’essai…';
    const {data,error}=await sb.rpc('end_my_organizer_trial',{p_workspace_id:S.workspace.id});
    if(error){b.disabled=false;b.textContent='Je veux arrêter mon essai et voir les offres payantes';return toast(error.message);}
    S.organizerAccess=data||{trial_active:false,requires_subscription:true,days_remaining:0};
    await loadAll();
    renderHome();
    toast('Essai terminé. Les offres payantes sont maintenant visibles.');
    return;
  }
  if(e.target?.id==='homeRequestUpgrade'){
    if(!isAdmin())return toast('Réservé à l’administrateur.');if(!confirm('Demander à faire évoluer ton espace SWÉ pour débloquer des modules avancés ?'))return;
    const {error}=await sb.rpc('request_workspace_upgrade',{p_workspace_id:S.workspace.id});if(error)return toast(error.message);S.commercialAccess.upgrade_requested_at=new Date().toISOString();renderHome();toast('Demande d’évolution envoyée ✅');return;
  }
});


document.addEventListener('change',e=>{if(e.target?.id==='homeCoorgQty')refreshCoorgPurchasePrice();});
document.addEventListener('input',e=>{if(e.target?.id==='homeCoorgQty')refreshCoorgPurchasePrice();});

document.addEventListener('change',e=>{
  if(e.target?.id==='myPlayerPublic'){
    const on=e.target.checked;
    if($('#myPlayerDiscoverable')){ $('#myPlayerDiscoverable').disabled=!on; if(!on)$('#myPlayerDiscoverable').checked=false; }
    if($('#myPlayerNotify'))$('#myPlayerNotify').disabled=false;
  }
});
document.addEventListener('change',e=>{if(e.target?.id==='saWorkspaceFilter')renderSuperAdminWorkspaces();});
document.addEventListener('click',async e=>{
  if(e.target?.id==='myPlayerCreate'){
    const name=$('#myPlayerCreateName').value.trim();if(!name)return toast('Indique ton nom ou ton pseudo joueur.');
    e.target.disabled=true;const {error}=await sb.rpc('ensure_my_global_player_profile',{p_display_name:name});e.target.disabled=false;if(error)return toast(error.message);await loadMyPlayerDashboard();toast('Ton ID joueur SWÉ est créé ✅');return;
  }
  if(e.target?.id==='myPlayerSave'){
    const name=$('#myPlayerName').value.trim();if(!name)return toast('Ton nom joueur est obligatoire.');
    e.target.disabled=true;const {error}=await sb.rpc('update_my_global_player_profile',{p_display_name:name,p_is_public:$('#myPlayerPublic').checked,p_discoverable:$('#myPlayerDiscoverable').checked,p_notify_upcoming_swes:$('#myPlayerNotify').checked,p_home_area:$('#myPlayerArea').value.trim()||null});e.target.disabled=false;if(error)return toast(error.message);await loadMyPlayerDashboard();toast('Profil joueur mis à jour ✅');return;
  }
  if(e.target?.id==='mySweHistorySearch'){
    const code=$('#mySweHistoryCode')?.value.trim();if(!code)return toast('Indique l’ID du tournoi ou de la ligue.');
    e.target.disabled=true;const {data,error}=await sb.rpc('find_swe_identity_source',{p_code:code});e.target.disabled=false;if(error)return toast(error.message);S.sweIdentitySource=data||null;renderSweIdentitySource();return;
  }
  const claimHistory=e.target?.closest?.('[data-claim-history-player]');if(claimHistory){
    const src=S.sweIdentitySource;if(!src)return;const player=(src.players||[]).find(p=>String(p.player_id)===String(claimHistory.dataset.claimHistoryPlayer));
    if(!confirm('Confirmer que tu es bien « '+(player?.name||'ce joueur')+' » ? Cette liaison associera ses statistiques à ton compte SWÉ.'))return;
    claimHistory.disabled=true;const {data,error}=await sb.rpc('claim_swe_identity_player',{p_source_type:src.source_type,p_source_id:src.source_id,p_player_id:claimHistory.dataset.claimHistoryPlayer});claimHistory.disabled=false;if(error)return toast(error.message);
    if(data?.status==='disputed'){S.sweIdentitySource=null;renderSweIdentitySource();await loadMyPlayerDashboard();return toast('Conflit détecté : les deux comptes sont placés en vérification. L’équipe SWÉ devra trancher.');}
    S.sweIdentitySource=null;renderSweIdentitySource();await loadMyPlayerDashboard();if(S.workspace)await loadAll();toast('Profil « '+(data?.player_name||'joueur')+' » relié à ton compte SWÉ ✅');return;
  }
  if(e.target?.id==='myPlayerSelfLink'){
    const playerId=$('#myPlayerSelfMember')?.value;if(!playerId)return toast('Choisis ton profil membre dans la liste.');
    const player=(S.players||[]).find(x=>String(x.id)===String(playerId));
    if(!confirm('Relier définitivement ton compte SWÉ au membre « '+(player?.name||'sélectionné')+' » dans ce groupe ?'))return;
    e.target.disabled=true;const {data,error}=await sb.rpc('link_my_member_player_to_swe',{p_workspace_id:S.workspace.id,p_player_id:playerId});e.target.disabled=false;
    if(error)return toast(error.message);await loadAll();await loadMyPlayerDashboard();toast('Compte lié à « '+(data?.player_name||player?.name||'membre')+' » • ID '+(data?.public_player_id||'SWÉ')+' ✅');return;
  }
  if(e.target?.id==='myPlayerRefresh'){await loadMyPlayerDashboard();toast('Profil actualisé ✅');return;}
  const accept=e.target?.closest?.('[data-player-invite-accept]');if(accept){accept.disabled=true;const {data,error}=await registerWithCooler('respond_global_player_tournament_invite',{p_invite_id:accept.dataset.playerInviteAccept,p_accept:true});accept.disabled=false;if(error)return toast(error.message);await loadMyPlayerDashboard();toast(data?.status==='waitlist'?'Invitation acceptée • tu es actuellement remplaçant.':'Invitation acceptée ✅');return;}
  const decline=e.target?.closest?.('[data-player-invite-decline]');if(decline){decline.disabled=true;const {error}=await sb.rpc('respond_global_player_tournament_invite',{p_invite_id:decline.dataset.playerInviteDecline,p_accept:false});decline.disabled=false;if(error)return toast(error.message);await loadMyPlayerDashboard();toast('Invitation refusée.');return;}
  const leave=e.target?.closest?.('[data-player-leave-public-swe]');
  if(leave){
    const tid=leave.dataset.playerLeavePublicSwe;
    if(!confirm('Te désinscrire de ce SWÉ ? Ta place sera libérée.'))return;
    leave.disabled=true;
    const {error}=await sb.rpc('leave_discoverable_tournament_v1',{p_tournament_id:tid});
    leave.disabled=false;
    if(error)return toast(error.message);
    await loadMyPlayerDashboard();
    document.dispatchEvent(new Event('swe:discovery-updated'));
    toast('Désinscription confirmée. Ta place est libérée.');
    return;
  }
  const direct=e.target?.closest?.('[data-player-direct-join]');if(direct){const tid=direct.dataset.playerDirectJoin;const pledgeEl=document.querySelector('[data-pledge-for="'+tid+'"]');const pledge=Math.min(500,Math.round(Math.max(0,Number(pledgeEl?.value||0))*100));direct.disabled=true;const {data,error}=await registerWithCooler('join_discoverable_tournament',{p_tournament_id:tid,p_third_half_pledge_cents:pledge});direct.disabled=false;if(error)return toast(error.message);if(data?.payment_required){const {data:pay,error:pe}=await sb.functions.invoke('stripe-create-entry-checkout',{body:{public_token:data.public_token,tournament_id:tid,player_id:data.player_id,payer_email:S.session?.user?.email||null,success_url:APP_URL+'?playerPayment=success',cancel_url:APP_URL+'?playerPayment=cancel'}});if(pe||pay?.error)return toast(pay?.error||pe?.message||'Impossible d’ouvrir le paiement.');if(pay?.url){location.href=pay.url;return;}}await loadMyPlayerDashboard();document.dispatchEvent(new Event('swe:discovery-updated'));toast(data?.status==='waitlist'?'Inscription enregistrée • tu es remplaçant.':'Inscription confirmée ✅');return;}
  const requestJoin=e.target?.closest?.('[data-player-request-join]');if(requestJoin){const tid=requestJoin.dataset.playerRequestJoin;const pledgeEl=document.querySelector('[data-pledge-for="'+tid+'"]');const msgEl=document.querySelector('[data-request-message-for="'+tid+'"]');const pledge=Math.min(500,Math.round(Math.max(0,Number(pledgeEl?.value||0))*100));requestJoin.disabled=true;const {error}=await registerWithCooler('request_discoverable_tournament',{p_tournament_id:tid,p_message:msgEl?.value.trim()||null,p_third_half_pledge_cents:pledge});requestJoin.disabled=false;if(error)return toast(error.message);await loadMyPlayerDashboard();document.dispatchEvent(new Event('swe:discovery-updated'));toast('Demande envoyée à l’organisateur ✅');return;}
  const payBtn=e.target?.closest?.('[data-player-pay]');if(payBtn){payBtn.disabled=true;const {data,error}=await sb.functions.invoke('stripe-create-entry-checkout',{body:{public_token:payBtn.dataset.publicToken,tournament_id:payBtn.dataset.tournamentId,player_id:payBtn.dataset.playerId,payer_email:S.session?.user?.email||null,success_url:APP_URL+'?playerPayment=success',cancel_url:APP_URL+'?playerPayment=cancel'}});payBtn.disabled=false;if(error||data?.error)return toast(data?.error||error?.message||'Impossible d’ouvrir le paiement.');if(data?.url)location.href=data.url;return;}
  const open=e.target?.closest?.('[data-open-player-opportunity]');if(open){location.href=open.dataset.openPlayerOpportunity;return;}
  if(e.target?.id==='playerDirectoryBtn'){
    if(!isAdmin())return toast('Réservé à l’administrateur.');
    e.target.disabled=true;const {data,error}=await sb.rpc('search_public_global_players',{p_workspace_id:S.workspace.id,p_query:$('#playerDirectorySearch').value.trim()||null,p_limit:50});e.target.disabled=false;if(error)return toast(error.message);S.playerDirectory=Array.isArray(data)?data:[];renderPlayerDirectoryCard();renderAdminPlayerRequests();return;
  }
  const invite=e.target?.closest?.('[data-directory-invite]');if(invite){
    const tid=$('#playerDirectoryTournament').value;if(!tid)return toast('Choisis d’abord le Swé à compléter.');
    const row=(S.playerDirectory||[]).find(r=>String(r.global_player_id)===String(invite.dataset.directoryInvite));
    if(!confirm('Inviter '+(row?.display_name||'ce joueur')+' à rejoindre ce Swé ?'))return;
    invite.disabled=true;const {error}=await sb.rpc('invite_public_player_to_tournament',{p_workspace_id:S.workspace.id,p_tournament_id:tid,p_global_player_id:invite.dataset.directoryInvite,p_message:'Ton profil public correspond à un besoin pour compléter ce Swé.'});invite.disabled=false;if(error)return toast(error.message);toast('Invitation envoyée dans son espace joueur SWÉ ✅');return;
  }
});

document.addEventListener('change',e=>{if(e.target?.id==='saWorkspaceFilter')renderSuperAdminWorkspaces();});
document.addEventListener('click',async e=>{
  if(e.target?.id==='saveOrganizerSettings'){if(!isAdmin())return;const b=e.target;b.disabled=true;const {data,error}=await sb.rpc('update_my_organizer_settings',{p_workspace_id:S.workspace.id,p_legal_status:$('#organizerLegalStatus').value,p_whatsapp_group_url:$('#organizerWhatsappGroup').value.trim()||null,p_whatsapp_contact_phone:$('#organizerWhatsappPhone').value.trim()||null});b.disabled=false;if(error)return toast(error.message);S.organizerSettings=data||null;renderStripeBilling();toast('Profil organisateur mis à jour ✅');return;}
  if(e.target?.id==='refreshPlayerRequests'){const {data,error}=await sb.rpc('list_workspace_player_requests',{p_workspace_id:S.workspace.id});if(error)return toast(error.message);S.playerRequests=Array.isArray(data)?data:[];renderAdminPlayerRequests();toast('Demandes actualisées ✅');return;}
  const a=e.target?.closest?.('[data-request-accept]');if(a){if(!confirm('Accepter cette demande de participation ?'))return;a.disabled=true;const {data,error}=await sb.rpc('respond_global_player_participation_request',{p_request_id:a.dataset.requestAccept,p_accept:true});a.disabled=false;if(error)return toast(error.message);await loadAll();renderAdminPlayerRequests();toast(data?.status==='payment_pending'?'Demande acceptée • le joueur doit maintenant payer sa place.':'Demande acceptée ✅');return;}
  const d=e.target?.closest?.('[data-request-decline]');if(d){if(!confirm('Refuser cette demande ?'))return;d.disabled=true;const {error}=await sb.rpc('respond_global_player_participation_request',{p_request_id:d.dataset.requestDecline,p_accept:false});d.disabled=false;if(error)return toast(error.message);await loadAll();renderAdminPlayerRequests();toast('Demande refusée.');return;}
});

$('#sendInvite').onclick=async()=>{
  if(!S.workspace)return;
  if(!(isAdmin()||(isCoorg()&&S.myPermissions.can_invite_coorganizers)))return toast('Tu n’es pas autorisé à inviter un co-organisateur.');
  if(S.coorgCount>=Number(S.workspaceFeatures.max_coorganizers||0))return toast('Limite de co-organisateurs atteinte.');
  const email=$('#inviteEmail').value.trim().toLowerCase();if(!email)return;
  const {data,error}=await sb.rpc('create_coorganizer_invite',{p_workspace_id:S.workspace.id,p_email:email});
  if(error)return toast(error.message);
  const inv=Array.isArray(data)?data[0]:data;
  S.lastCreatedInvite=inv||null;
  if(isAdmin()){const codeRes=await sb.rpc('admin_get_coorganizer_swe_code',{p_workspace_id:S.workspace.id,p_email:email});if(!codeRes.error&&codeRes.data){S.lastCreatedInvite.swe_code=codeRes.data.code;S.lastCreatedInvite.public_player_id=codeRes.data.public_player_id||null;try{await navigator.clipboard.writeText(codeRes.data.code)}catch(_e){}}}
  $('#inviteEmail').value='';
  if(isAdmin())await loadAll();else renderAccess();
  toast(S.lastCreatedInvite?.swe_code?'Co-gestionnaire ajouté ✅ Code SWÉ '+S.lastCreatedInvite.swe_code+' copié.':'Invitation créée ✅ Utilise Copier le lien ou WhatsApp.');
};
$('#copyPublicLink').onclick=async()=>{
  const link=$('#publicLink').value;if(!link)return;
  try{await navigator.clipboard.writeText(link);toast('Lien public copié ✅')}
  catch(e){$('#publicLink').focus();$('#publicLink').select();toast('Lien sélectionné : copie-le.')}
};



function guestLabel(pl){
  if(!pl||pl.is_group_member!==false)return '';
  const host=pl.guest_of_player_id?p(pl.guest_of_player_id):null;
  return host?'Invité de '+host.name:'Invité';
}
function playerDisplayName(pl){
  if(!pl)return '';
  const g=guestLabel(pl);
  return pl.name+(g?' — '+g:'');
}
function refreshGuestOfSelect(){
  const sel=$('#guestOfPlayer');if(!sel)return;
  const keep=sel.value;
  sel.innerHTML='<option value="">Guest de… (facultatif)</option>'+S.players.filter(x=>x.active&&x.is_group_member!==false).map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join('');
  if([...sel.options].some(o=>o.value===keep))sel.value=keep;
}
function skillRoleLabel(role){
  return ({defenseur:'🛡️ Défenseur',metronome:'🎼 Métronome',ratisseur:'🧹 Ratisseur',finisseur:'🥅 Finisseur',dribbleur:'🪄 Dribbleur',frappeur:'💥 Frappeur',top_player:'⭐ Top player'})[role]||'—';
}
function playerSkillAggregate(playerId){
  return S.skillAggregates.find(r=>r.player_id===playerId)||null;
}
function playerSkillReviewSummary(player){
  const all=S.skillReviews.filter(r=>r.player_id===player.id);
  const adminUid=S.session?.user?.id||null;
  const valid=all.filter(r=>Number.isFinite(Number(r.rating)));
  const coorgReviews=valid.filter(r=>String(r.evaluator_user_id)!==String(adminUid));
  const adminReview=valid.find(r=>String(r.evaluator_user_id)===String(adminUid))||null;
  const avgField=(field)=>{
    const vals=valid.map(r=>Number(r[field])).filter(Number.isFinite);
    return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null;
  };
  const roles={};
  valid.forEach(r=>{if(r.preferred_role)roles[r.preferred_role]=(roles[r.preferred_role]||0)+1});
  const topRole=Object.entries(roles).sort((a,b)=>b[1]-a[1])[0]?.[0]||null;
  return {
    reviews:valid,coorgReviews,adminReview,
    count:valid.length,
    avg:avgField('rating'),
    cardio:avgField('cardio'),dribble:avgField('dribble'),collectif:avgField('collectif'),frappe:avgField('frappe'),
    topRole
  };
}
// Normal registrations keep their single RPC. Only a blocked attempt gets a
// challenge, bound to that player, and an explicit retry with the original args.
function askWithdrawalCooler(name){
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');
    dialog.id='sweWithdrawalCooler';
    dialog.setAttribute('aria-labelledby','coolerTitle');
    dialog.style.cssText='width:min(92vw,430px);max-height:90dvh;box-sizing:border-box;overflow:auto;padding:22px;border:none;border-radius:20px;background:white;color:#102744;box-shadow:0 15px 60px #001a3844';
    dialog.innerHTML=`<style>#sweWithdrawalCooler::backdrop{background:#071d37a8}#sweWithdrawalCooler button{white-space:normal;min-height:44px}#sweWithdrawalCooler button:disabled{opacity:.48}</style>
      <h2 id="coolerTitle" style="font-size:1.24rem;margin:0 0 12px">🧊 Glacière du prochain Swé</h2>
      <p style="line-height:1.5;margin:0 0 16px"><strong></strong>Après un désistement de dernière minute, tu dois t’engager à apporter la glacière pour pouvoir t’inscrire à ce Swé.</p>
      <label style="display:flex;align-items:flex-start;gap:12px;cursor:pointer;padding:15px;background:#eff8ff;border-radius:14px;font-weight:700;line-height:1.5;color:#102744">
        <input type="checkbox" style="flex:none;width:21px;height:21px;margin:2px 0 0;accent-color:#145aca">
        <span>Je confirme que j’apporterai une glacière avec des glaçons et au moins 12 bières.</span>
      </label>
      <p style="font-size:.9rem;line-height:1.4;color:#475569">Cet engagement est indépendant du paiement de ta place.</p>
      <div style="display:grid;gap:8px"><button type="button" class="primary" disabled>Je confirme et je poursuis</button>
      <button type="button" class="light">Annuler</button></div>`;
    dialog.querySelector('strong').textContent=name?name+', ':'';
    const checkbox=dialog.querySelector('input'),[yes,no]=dialog.querySelectorAll('button');
    checkbox.onchange=()=>{yes.disabled=!checkbox.checked;};
    yes.onclick=()=>{if(checkbox.checked)dialog.close('confirmed');};
    no.onclick=()=>dialog.close();
    dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue==='confirmed'&&checkbox.checked);};
    document.body.append(dialog);dialog.showModal();
  });
}
async function registerWithCooler(operation,args){
  const response=await sb.rpc(operation,args);
  if(response.error?.code!=='SW412')return response;
  let challenge;
  try{challenge=JSON.parse(response.error.details);}catch{return response;}
  if(!challenge?.commitment_id||!challenge.player_id)return response;
  if(args.p_player_id&&challenge.player_id!==args.p_player_id)return response;
  const name=window.__swePublicCompositionContext?.players?.find(p=>p.id===challenge.player_id)?.name;
  if(!await askWithdrawalCooler(name))return {error:{message:'Inscription annulée. La glacière reste à confirmer.'}};
  return sb.rpc('confirm_cooler_and_register_v1',{p_operation:operation,p_args:args,
    p_player_id:challenge.player_id,p_commitment_id:challenge.commitment_id,p_confirmed:true});
}

function withdrawalCoolerControl(player){
  const w=S.workspace.id;
  const row=document.createElement('div');
  row.className='row';row.style.cssText='margin:10px 0;gap:8px;flex-wrap:wrap';
  const info=document.createElement('span'),action=document.createElement('button'),remove=document.createElement('button');
  info.style.cssText='flex:1 1 190px;font-size:.9rem;line-height:1.45';
  action.type=remove.type='button';action.className=remove.className='light smallbtn';
  action.dataset.coolerFor=player.id;
  remove.textContent='Retirer la demande';
  function paint(){
    const entry=S.withdrawalCoolers?.[player.id],confirmed=entry?.confirmed_at;
    info.textContent=confirmed?'✅ Glacière confirmée pour '+entry.tournament+(entry.date?' · '+entry.date.split('-').reverse().join('/'):'')
      :entry?'🧊 Glacière à confirmer à la prochaine inscription':'Désistement de dernière minute';
    info.style.color=confirmed?'#087252':entry?'#994900':'#475569';
    action.textContent=confirmed?'Exiger à nouveau la glacière':'🧊 Exiger la glacière';
    action.hidden=!!entry&&!confirmed;remove.hidden=!entry;
    remove.textContent=confirmed?'Effacer le suivi':'Retirer la demande';
  }
  async function change(required){
    const question=required?'À sa prochaine inscription, '+player.name+' devra confirmer qu’il apporte une glacière avec des glaçons et au moins 12 bières. Activer cette demande ?'
      :'Retirer le suivi de la glacière pour '+player.name+' ?';
    if(!confirm(question))return;
    action.disabled=remove.disabled=true;
    try{
      const {data,error}=await sb.rpc('admin_set_withdrawal_cooler_v1',{p_workspace_id:w,p_player_id:player.id,p_required:required});
      if(error)throw error;
      if(w!==S.workspace?.id)return;
      S.withdrawalCoolers=data||{};
      paint();
      toast(required?'Glacière demandée à la prochaine inscription.':'Suivi de la glacière retiré.');
    }catch(e){toast(e.message||'Enregistrement impossible. Réessaie.');}
    finally{action.disabled=remove.disabled=false;}
  }
  action.onclick=()=>change(true);remove.onclick=()=>change(false);
  row.append(info,action,remove);paint();return row;
}


function memberType64(x){
 return x.is_group_member===false?'guest':x.global_player_id||x.swe_linked?'linked':'local';
}
function memberTabs64(id,apply){
 const el=document.getElementById(id);
 if(!el)return;
 if(el.dataset.space!==S.workspace?.id){el.dataset.space=S.workspace?.id||'';el.dataset.filter='all'}
 const segments=[['all','Tous'],['linked','Rattachés à SWÉ'],['local','Membres sans compte lié'],['guest','Invités']];
 el.replaceChildren();
 function select(key){
  el.dataset.filter=key;
  for(const btn of el.children)btn.setAttribute('aria-pressed',String(btn.dataset.key===key));
  apply(key);
 }
 for(const [key,label] of segments){
  const btn=document.createElement('button');btn.type='button';btn.dataset.key=key;
  btn.textContent=label+(id==='memberTabs64'?' · '+S.players.filter(x=>key==='all'||memberType64(x)===key).length:'');
  btn.onclick=()=>select(key);el.append(btn);
 }
 select(el.dataset.filter||'all');
}
// Status and membership filters are independent and remain selected after a roster reload.
function playerActivityTabs64(box){
  const host=document.getElementById('playerActivityTabs64');
  if(!host||!box)return;
  if(host.dataset.space!==S.workspace?.id){host.dataset.space=S.workspace?.id||'';host.dataset.filter='all';}
  const active=S.players.filter(x=>x.active===true).length;
  const segments=[['all','Tous les statuts',S.players.length],['active','Actifs',active],['inactive','Inactifs',S.players.length-active]];
  host.replaceChildren();
  function select(key){
    host.dataset.filter=key;box.dataset.activityFilter=key;
    for(const btn of host.children)btn.setAttribute('aria-pressed',String(btn.dataset.key===key));
  }
  for(const [key,label,count] of segments){
    const btn=document.createElement('button');btn.type='button';btn.dataset.key=key;
    btn.textContent=label+' · '+count;
    btn.onclick=()=>select(key);host.append(btn);
  }
  select(segments.some(([key])=>key===host.dataset.filter)?host.dataset.filter:'all');
}
// Keep team-code changes local to the selected player card; never rebuild the roster.
function playerTeamCodeControl(player,coorganizer=false){
  const workspace=S.workspace?.id,user=S.session?.user?.id;
  const codeRow=document.createElement('div');codeRow.className='row swe-player-team-code';
  codeRow.style.cssText=coorganizer?'margin-top:8px;flex-wrap:wrap;padding:10px;background:#fffaf0;border:1px solid #f3dfae;border-radius:14px':'margin-top:8px;flex-wrap:wrap';
  const codeInfo=document.createElement('span');codeInfo.style.flex='1';codeInfo.setAttribute('aria-live','polite');
  const gen=document.createElement('button'),tog=document.createElement('button');
  gen.type=tog.type='button';gen.className='player-action-code';
  const current=()=>S.teamCodes.find(c=>String(c.player_id)===String(player.id));
  let busy=false;
  function paint(){
    const existing=current();
    codeInfo.innerHTML='<b>Code création d’équipe :</b> '+(existing?'<code style="font-size:1rem">'+esc(existing.code)+'</code> '+(existing.enabled?'🟢 Autorisé':'⚪ Désactivé'):'Aucun code');
    gen.textContent=busy?'Enregistrement…':existing?'Régénérer':coorganizer?'Générer':'Générer un code';
    gen.disabled=tog.disabled=busy;
    if(existing){
      tog.textContent=existing.enabled?'Désactiver':'Réactiver';
      tog.className=existing.enabled?'player-action-disable':'player-action-enable';
      if(tog.parentNode!==codeRow)codeRow.append(tog);
    }else if(tog.parentNode===codeRow)tog.remove();
  }
  async function change(generate){
    if(busy||!sameWorkspace(workspace,user))return;
    const existing=current();
    if(generate&&existing&&!confirm('Régénérer le code de '+player.name+' ? L’ancien code ne fonctionnera plus.'))return;
    if(!generate&&!existing)return;
    const enabled=generate?true:!existing.enabled;
    busy=true;paint();
    try{
      const {data,error}=generate
        ?await sb.rpc('admin_generate_player_team_code',{p_player_id:player.id})
        :await sb.rpc('admin_set_player_team_code_enabled',{p_player_id:player.id,p_enabled:enabled});
      if(!sameWorkspace(workspace,user))return;
      if(error)throw error;
      const saved={player_id:player.id,code:generate?String(data):existing.code,enabled,updated_at:new Date().toISOString()};
      const index=S.teamCodes.findIndex(c=>String(c.player_id)===String(player.id));
      if(index===-1)S.teamCodes.push(saved);else Object.assign(S.teamCodes[index],saved);
    }catch(error){
      if(sameWorkspace(workspace,user))toast(error?.message||'Impossible de modifier le code équipe.');
    }finally{
      busy=false;
      if(sameWorkspace(workspace,user))paint();
    }
  }
  gen.onclick=()=>change(true);
  tog.onclick=()=>change(false);
  codeRow.append(codeInfo,gen);paint();
  return codeRow;
}
// A player's availability is independent of team-code and guest creation permissions.
function playerProfileStatusControl(player){
  const workspace=S.workspace?.id,user=S.session?.user?.id;
  const toggle=document.createElement('button');
  toggle.type='button';
  toggle.dataset.playerStatusAction=player.active?'deactivate':'reactivate';
  toggle.textContent=player.active?'Désactiver le profil':'▶ Réactiver le profil';
  toggle.className=player.active?'player-action-disable':'player-action-enable player-profile-reactivate';
  toggle.setAttribute('aria-label',(player.active?'Désactiver le profil de ':'Réactiver le profil de ')+player.name);
  toggle.onclick=async()=>{
    if(toggle.disabled||!sameWorkspace(workspace,user))return;
    const next=!player.active;
    if(!confirm(next?'Réactiver '+player.name+' dans le groupe ?':'Suspendre '+player.name+' du groupe ? Son historique sera conservé.'))return;
    toggle.disabled=true;
    try{
      const {error}=await sb.rpc('admin_set_player_active',{p_player_id:player.id,p_active:next});
      if(!sameWorkspace(workspace,user))return;
      if(error)throw error;
      await loadAll();
      if(sameWorkspace(workspace,user))toast(next?'Joueur réactivé ✅':'Joueur suspendu.');
    }catch(error){
      if(sameWorkspace(workspace,user))toast(error?.message||'Impossible de modifier le statut du profil.');
    }finally{toggle.disabled=false;}
  };
  return toggle;
}
function renderPlayers(){
  const mergeHost=document.getElementById('workspacePlayerMerge');
  if(mergeHost){
    const workspace=S.workspace?.id;
    mergeHost.hidden=!isAdmin()||S.publicMode;
    if(mergeHost.hidden){mergeHost.replaceChildren();delete mergeHost.dataset.workspace}
    else if(window.mountPlayerMerge && mergeHost.dataset.workspace!==workspace){
      mergeHost.dataset.workspace=workspace;
      const call=async(name,args)=>{const r=await sb.rpc(name,args);if(r.error)throw r.error;return r.data};
      window.mountPlayerMerge(mergeHost,
        ()=>call('get_admin_workspace_players',{p_workspace_id:workspace}),
        (source,target)=>call('merge_workspace_players',{p_source:source,p_target:target}),
        async()=>{if(S.workspace?.id===workspace){document.dispatchEvent(new Event('swe:player-merge-complete'));await loadAll()}});
    }
  }
  const box=$('#playersList');box.innerHTML='';
  memberTabs64('memberTabs64',key=>box.dataset.segment=key);
  playerActivityTabs64(box);
  if(isCoorg()){
    const info=document.createElement('div');info.className='readonly-note';
    info.innerHTML=S.workspaceFeatures.player_ratings_enabled
      ?'👥 <b>'+S.players.length+' joueur'+(S.players.length>1?'s':'')+'</b> accessible'+(S.players.length>1?'s':'')+'. Tu peux consulter les critères et donner ton évaluation pour chaque joueur.<div style="margin-top:7px;padding:8px 10px;border-radius:10px;background:#fff3cd;color:#6b4f00"><b>🔒 Confidentiel :</b> les évaluations sont croisées de manière indépendante et suivent l’ID SWÉ du joueur.</div>'
      :'👥 <b>'+S.players.length+' joueur'+(S.players.length>1?'s':'')+'</b> dans le groupe. Le module Notation est désactivé : seules les informations joueurs et les actions autorisées sont disponibles.';
    box.appendChild(info);
  }
  refreshGuestOfSelect();
  S.players.forEach(x=>{
    const d=document.createElement('div');d.className='player'+(x.is_group_member===false?' guest-row':'');d.dataset.playerId=String(x.id);d.dataset.swePlayerId44=String(x.id);d.dataset.member64=memberType64(x);d.dataset.playerActive=String(x.active===true);
    const top=document.createElement('div');top.className='row';
    const info=document.createElement('span');info.style.flex='1';
    const g=guestLabel(x);
    let meta=(x.active?'Actif':'Inactif')+(g?' • '+esc(g):' • '+(memberType64(x)==='linked'?'Compte SWÉ rattaché':'Membre sans compte lié'));
    const participationCount=S.playerParticipations?.[canonicalPlayerId(x.id)];
    if(Number.isFinite(participationCount))meta+=' • '+participationCount+' tournoi'+(participationCount>1?'s':'')+' joué'+(participationCount>1?'s':'');
    if(S.workspaceFeatures.player_ratings_enabled&&isAdmin()){
      const aggregate=playerSkillAggregate(x.id);
      meta+=aggregate&&Number(aggregate.voter_count)>0?' • Moyenne '+(Number(aggregate.avg_rating)*2).toFixed(1)+'/10 • '+aggregate.voter_count+' votant'+(Number(aggregate.voter_count)>1?'s':''):' • Aucun avis';
    }else if(S.workspaceFeatures.player_ratings_enabled&&isCoorg()){
      const aggregate=playerSkillAggregate(x.id);
      if(aggregate&&Number(aggregate.voter_count)>0)meta+=' • Verdict des co-gestionnaires : '+(Number(aggregate.avg_rating)*2).toFixed(1)+'/10';
    }
    info.innerHTML='<b>'+esc(x.name)+'</b>'+(x.is_group_member===false?'<span class="guest-badge">Guest</span>':'')+
      '<div class="muted">'+meta+'</div><div data-group-state40="1">'+(x.is_group_member===false?'Invité · ne fait pas partie du groupe':'Membre du groupe')+'</div>';
    if(isAdmin()){
      const toggle=playerProfileStatusControl(x);
      const del=document.createElement('button');
      del.textContent='🗑 Supprimer';
      del.className='danger smallbtn';
      del.onclick=async()=>{
        if(!confirm('Supprimer '+x.name+' du groupe ?\n\nSi ce joueur possède déjà un historique sportif, il sera suspendu afin de préserver ses statistiques.'))return;
        del.disabled=true;
        const {data,error}=await sb.rpc('remove_player_member',{p_player_id:x.id});
        del.disabled=false;
        if(error)return toast(error.message);
        await loadAll();
        toast(data==='archived'?'Joueur suspendu : historique conservé.':'Joueur supprimé.');
      };
      top.append(info,toggle,del);
    }else if(isCoorg()){
      top.append(info);
    }else top.append(info);
    top.classList.add('head65');
    info.className='identity65';
    d.appendChild(top);
    if(isAdmin()&&!S.publicMode)d.appendChild(withdrawalCoolerControl(x));

    if(isAdmin()&&S.workspaceFeatures.player_ratings_enabled){
      const summary=playerSkillReviewSummary(x);
      const aggregate=playerSkillAggregate(x.id);
      const reviewBox=document.createElement('div');reviewBox.style.cssText='margin-top:8px;padding:10px 12px;border:1px solid #dbe8df;border-radius:13px;background:#f8fbf9';
      if(!summary.count){
        reviewBox.innerHTML='<b>📊 Synthèse des évaluations</b><div class="muted small" style="margin-top:4px">Aucune évaluation pour le moment.</div>';
      }else{
        const n=v=>v==null?'—':(Number(v)*2).toFixed(1)+'/10';
        const chips='<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:7px">'+
          '<span class="guest-badge">❤️ Cardio '+n(aggregate?.avg_cardio??summary.cardio)+'</span>'+
          '<span class="guest-badge">🪄 Dribble '+n(aggregate?.avg_dribble??summary.dribble)+'</span>'+
          '<span class="guest-badge">🤝 Collectif '+n(aggregate?.avg_collectif??summary.collectif)+'</span>'+
          '<span class="guest-badge">🎯 Frappe '+n(aggregate?.avg_frappe??summary.frappe)+'</span>'+
          '<span class="guest-badge">'+skillRoleLabel(aggregate?.top_role||summary.topRole)+'</span></div>';
        const roleName=r=>skillRoleLabel(r.preferred_role).replace(/^[^ ]+\s/,'');
        const voters=summary.reviews.map(r=>{
          const who=String(r.evaluator_user_id)===String(S.session?.user?.id)?'Admin':((r.evaluator_email||'Co-organisateur').split('@')[0]);
          const detail='Cardio '+(r.cardio==null?'—':Number(r.cardio)*2)+'/10 • Dribble '+(r.dribble==null?'—':Number(r.dribble)*2)+'/10 • Collectif '+(r.collectif==null?'—':Number(r.collectif)*2)+'/10 • Frappe '+(r.frappe==null?'—':Number(r.frappe)*2)+'/10 • Rôle : '+roleName(r);
          return '<span title="'+esc(detail)+'" style="display:inline-flex;gap:4px;align-items:center;margin:4px 6px 0 0;padding:5px 8px;border-radius:9px;background:#fff;border:1px solid #e3ebe6;cursor:help"><b>'+esc(who)+'</b> '+(Number(r.rating)*2).toFixed(1)+'/10 <small>ⓘ</small></span>';
        }).join('');
        const count=Number(aggregate?.voter_count??summary.count);
        const avg=aggregate?.avg_rating!=null?Number(aggregate.avg_rating):summary.avg;
        reviewBox.innerHTML='<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><b>📊 Synthèse des évaluations</b><span><b>'+(avg*2).toFixed(1)+'/10</b> • '+count+' votant'+(count>1?'s':'')+'</span></div>'+chips+'<div class="small muted" style="margin-top:5px">Survole une note ⓘ pour voir son détail.</div><div class="small" style="margin-top:2px">'+voters+'</div>';
      }
      d.appendChild(reviewBox);
    }

    if(isAdmin()){
      const identityBox=document.createElement('div');identityBox.className='player-link-box';
      if(x.global_player_id){
        identityBox.innerHTML='<div><b>🪪 Identité SWÉ liée</b><div class="muted small">Ce membre est rattaché à un compte SWÉ. La liaison ne peut être modifiée que par le Super Admin.</div></div><span class="linked-ok">✓ LIÉ</span>';
      }else{
        identityBox.innerHTML='<div><b>🪪 Aucun compte SWÉ lié</b><div class="muted small">Le joueur pourra récupérer ses statistiques après création de son compte, en recherchant l’ID du tournoi ou l’ID SWÉ de la ligue puis en sélectionnant son nom.</div></div><span class="guest-badge">NON LIÉ</span>';
      }
      d.appendChild(identityBox);
      const declaredBox=document.createElement('div');declaredBox.style.cssText='margin-top:8px;padding:9px 10px;border:1px solid #dce8df;border-radius:10px';
      const declaredBtn=document.createElement('button');declaredBtn.type='button';declaredBtn.className='light smallbtn';declaredBtn.textContent='📧 Coordonnées déclarées à l’inscription';
      const declaredOut=document.createElement('div');declaredOut.className='small muted';declaredOut.style.marginTop='5px';
      declaredBtn.onclick=async()=>{declaredBtn.disabled=true;declaredOut.textContent='Chargement…';try{
        const {data,error}=await sb.rpc('admin_registration_contact_v1',{p_workspace_id:S.workspace.id,p_player_id:x.id});if(error)throw error;
        declaredOut.replaceChildren();
        if(!data){declaredOut.textContent='Aucune coordonnée déclarée pour une inscription confirmée ou en attente.';return;}
        const heading=document.createElement('strong');heading.textContent='Déclaration à vérifier • '+(data.tournament_name||'SWÉ');
        const email=document.createElement('div');email.textContent='Email : '+data.email;
        const phone=document.createElement('div');phone.textContent='Téléphone : '+data.phone;
        const match=document.createElement('div');match.textContent=data.phone_match==='match'?'Le numéro correspond à celui de la fiche existante (déclaration non vérifiée).':data.phone_match==='different'?'Le numéro diffère de la fiche existante : vérifie avec le joueur.':'Aucun numéro existant à comparer.';
        declaredOut.append(heading,email,phone,match);
      }catch(error){declaredOut.textContent=error?.message||'Coordonnées indisponibles.';}finally{declaredBtn.disabled=false;}};
      declaredBox.append(declaredBtn,declaredOut);d.appendChild(declaredBox);

      const edit=document.createElement('div');edit.className='row swe-player-editor';edit.style.marginTop='8px';edit.style.flexWrap='wrap';
      const nameInput=document.createElement('input');nameInput.style.flex='1';nameInput.value=x.name||'';nameInput.placeholder='Nom du joueur';
      const status=document.createElement('select');status.style.flex='1';
      status.innerHTML='<option value="member">Membre</option><option value="guest">Guest</option>';
      status.value=x.is_group_member===false?'guest':'member';

      const host=document.createElement('select');host.style.flex='1';
      host.innerHTML='<option value="">Guest de…</option>'+S.players.filter(y=>y.id!==x.id&&y.active&&y.is_group_member!==false).map(y=>'<option value="'+y.id+'">'+esc(y.name)+'</option>').join('');
      host.value=x.guest_of_player_id||'';
      host.classList.toggle('hidden',status.value!=='guest');
      status.onchange=()=>host.classList.toggle('hidden',status.value!=='guest');

      const phone=document.createElement('input');phone.type='tel';phone.inputMode='tel';phone.placeholder='Mobile (privé)';
      phone.style.flex='1';phone.value=(S.contacts.find(c=>c.player_id===x.id)?.phone_number)||'';

      const save=document.createElement('button');save.textContent='Enregistrer les infos';save.className='player-action-save';
      save.onclick=async()=>{
        const isMember=status.value==='member';save.disabled=true;
        const {error}=await sb.rpc('manager_update_player_personal_info',{
          p_player_id:x.id,p_name:nameInput.value.trim(),p_is_group_member:isMember,
          p_guest_of_player_id:isMember?null:(host.value||null),p_phone_number:phone.value.trim()||null
        });
        save.disabled=false;if(error)return toast(error.message);
        x.name=nameInput.value.trim();x.is_group_member=isMember;x.guest_of_player_id=isMember?null:(host.value||null);
        const found=S.contacts.find(c=>c.player_id===x.id);if(found)found.phone_number=phone.value.trim()||null;else S.contacts.push({player_id:x.id,phone_number:phone.value.trim()||null});
        await loadAll();
        toast('Informations de '+x.name+' mises à jour ✅');
      };
      edit.append(nameInput,status,host,phone,save);d.appendChild(edit);

      if(x.is_group_member!==false){
        d.appendChild(playerTeamCodeControl(x));
        const guestControl=document.createElement('div');guestControl.className='player-link-box';guestControl.style.flexWrap='wrap';
        const guestInfo=document.createElement('div');const guestCount=S.players.filter(g=>String(g.guest_of_player_id||'')===String(x.id)&&g.active&&!g.is_group_member).length;
        guestInfo.innerHTML='<b>Invitations · '+guestCount+' invité'+(guestCount!==1?'s':'')+' actif'+(guestCount!==1?'s':'')+'</b><div class="small muted">'+(x.guest_creation_blocked?'Nouveaux invités bloqués · anciens invités autorisés.':'Création de nouveaux invités autorisée.')+'</div>';
        const guestToggle=document.createElement('button');guestToggle.type='button';guestToggle.className=x.guest_creation_blocked?'player-action-enable':'light smallbtn';guestToggle.textContent=x.guest_creation_blocked?'Autoriser les nouveaux invités':'Bloquer les nouveaux invités';
        guestToggle.onclick=async()=>{const next=!x.guest_creation_blocked;if(!confirm(next?'Autoriser '+x.name+' à créer de nouvelles fiches invités ?':'Bloquer la création de nouvelles fiches invités pour '+x.name+' ? Le joueur pourra toujours s’inscrire et réinviter ses anciens invités.'))return;guestToggle.disabled=true;const {error}=await sb.rpc('admin_set_guest_creation_blocked_v1',{p_player_id:x.id,p_blocked:next});guestToggle.disabled=false;if(error)return toast(error.message);await loadAll();toast(next?'Création de nouveaux invités autorisée.':'Création de nouveaux invités bloquée.');};
        guestControl.append(guestInfo,guestToggle);d.appendChild(guestControl);
      }
    }
    if(isCoorg()&&S.myPermissions.can_edit_player_personal_info){
      const edit=document.createElement('div');edit.className='row swe-player-editor';edit.style.cssText='margin-top:8px;flex-wrap:wrap;padding:10px;background:#f7f9ff;border:1px solid #dfe5f4;border-radius:14px';
      const nameInput=document.createElement('input');nameInput.style.flex='1';nameInput.value=x.name||'';nameInput.placeholder='Nom du joueur';
      const status=document.createElement('select');status.style.flex='1';status.innerHTML='<option value="member">Membre</option><option value="guest">Guest</option>';status.value=x.is_group_member===false?'guest':'member';
      const host=document.createElement('select');host.style.flex='1';host.innerHTML='<option value="">Guest de…</option>'+S.players.filter(y=>y.id!==x.id&&y.active&&y.is_group_member!==false).map(y=>'<option value="'+y.id+'">'+esc(y.name)+'</option>').join('');host.value=x.guest_of_player_id||'';host.classList.toggle('hidden',status.value!=='guest');status.onchange=()=>host.classList.toggle('hidden',status.value!=='guest');
      const phone=document.createElement('input');phone.type='tel';phone.inputMode='tel';phone.placeholder='Mobile (privé)';phone.style.flex='1';phone.value=(S.contacts.find(c=>c.player_id===x.id)?.phone_number)||'';
      const saveInfo=document.createElement('button');saveInfo.textContent='💾 Infos joueur';saveInfo.className='primary';
      saveInfo.onclick=async()=>{const isMember=status.value==='member';saveInfo.disabled=true;const {error}=await sb.rpc('manager_update_player_personal_info',{p_player_id:x.id,p_name:nameInput.value.trim(),p_is_group_member:isMember,p_guest_of_player_id:isMember?null:(host.value||null),p_phone_number:phone.value.trim()||null});saveInfo.disabled=false;if(error)return toast(error.message);x.name=nameInput.value.trim();x.is_group_member=isMember;x.guest_of_player_id=isMember?null:(host.value||null);const found=S.contacts.find(c=>c.player_id===x.id);if(found)found.phone_number=phone.value.trim()||null;else S.contacts.push({player_id:x.id,phone_number:phone.value.trim()||null});await loadAll();toast('Informations mises à jour ✅');};
      edit.append(nameInput,status,host,phone,saveInfo);d.appendChild(edit);
    }
    if(isCoorg()&&S.myPermissions.can_delete_members){
      const deleteRow=document.createElement('div');deleteRow.className='row';deleteRow.style.cssText='margin-top:8px;justify-content:flex-end';
      const del=document.createElement('button');del.textContent='🗑 Supprimer du groupe';del.className='danger smallbtn';
      del.onclick=async()=>{if(!confirm('Supprimer '+x.name+' du groupe ?\n\nSon historique sportif sera conservé si nécessaire.'))return;del.disabled=true;const {data,error}=await sb.rpc('remove_player_member',{p_player_id:x.id});del.disabled=false;if(error)return toast(error.message);await loadAll();toast(data==='archived'?'Joueur suspendu : historique conservé.':'Joueur supprimé.');};
      deleteRow.appendChild(del);d.appendChild(deleteRow);
    }
    if(isCoorg()&&S.myPermissions.can_generate_team_codes&&x.is_group_member!==false)d.appendChild(playerTeamCodeControl(x,true));
    if(S.workspaceFeatures.player_ratings_enabled&&isCoorg()&&S.myLinkedPlayerId&&String(S.myLinkedPlayerId)===String(x.id)){
      const selfNote=document.createElement('div');selfNote.style.cssText='margin-top:8px;padding:9px 10px;border-radius:12px;background:#f3f4f6;color:#4b5563;border:1px solid #e5e7eb';
      selfNote.innerHTML='<b>👤 Ton profil</b><div class="small">On te connaît 😏 : pas question de te mettre 10/10 partout ! Ton propre profil est donc hors vote 😂.</div>';
      d.appendChild(selfNote);
    }
    if(S.workspaceFeatures.player_ratings_enabled&&(isAdmin()||isCoorg())&&!(isCoorg()&&S.myLinkedPlayerId&&String(S.myLinkedPlayerId)===String(x.id))){
      const existing=S.myRatings.find(r=>r.player_id===x.id);
      const rate=document.createElement('div');rate.className='player-skill-review player-rating-card';
      const aggregate=playerSkillAggregate(x.id);
      const aggText=aggregate&&Number(aggregate.voter_count)>0?(isCoorg()?'<div class="player-rating-verdict"><b>🕵️ Verdict collectif</b><strong>'+(Number(aggregate.avg_rating)*2).toFixed(1)+'/10</strong></div>':'<div class="player-rating-verdict"><b>🕵️ Verdict collectif</b><span><strong>'+(Number(aggregate.avg_rating)*2).toFixed(1)+'/10</strong> • '+aggregate.voter_count+' évaluation'+(Number(aggregate.voter_count)>1?'s':'')+'</span></div>'):'<div class="player-rating-verdict is-empty">📊 Pas encore assez d’avis pour une moyenne.</div>';
      const title=document.createElement('div');title.className='player-rating-head';title.innerHTML='<div class="player-rating-title-row"><b>⚽ Mon évaluation</b><span class="player-rating-private">🔒 CONFIDENTIEL</span></div><div class="muted small player-rating-scale">1 à renforcer · 2 moyen · 3 bon · 4 très bon · 5 excellent</div><div class="player-rating-balance">⚖️ Ces critères alimentent la création des équipes équilibrées.</div>'+aggText;
      const criteria=document.createElement('div');criteria.className='player-rating-criteria';
      const values={};
      const labels={cardio:'❤️ Cardio',dribble:'🪄 Dribble',collectif:'🤝 Collectif',frappe:'🎯 Frappe'};
      const levelText={1:'À renforcer',2:'Moyen',3:'Bon',4:'Très bon',5:'Excellent'};
      Object.entries(labels).forEach(([key,txt])=>{
        const wrap=document.createElement('label');wrap.className='player-rating-field';
        const cap=document.createElement('span');cap.className='player-rating-label';cap.textContent=txt;
        const sel=document.createElement('select');sel.className='player-rating-select';sel.setAttribute('aria-label',txt);sel.innerHTML='<option value="">—</option>'+[1,2,3,4,5].map(n=>'<option value="'+n+'">'+(n*2)+'/10 · '+levelText[n]+'</option>').join('');
        if(existing?.[key])sel.value=String(existing[key]);
        values[key]=sel;wrap.append(cap,sel);criteria.appendChild(wrap);
      });
      const roleWrap=document.createElement('label');roleWrap.className='player-rating-role';
      roleWrap.innerHTML='<span class="player-rating-label">🧭 Rôle de prédilection</span>';
      const role=document.createElement('select');role.className='player-rating-select';role.setAttribute('aria-label','Rôle de prédilection');
      role.innerHTML='<option value="">Choisir…</option><option value="defenseur">🛡️ Défenseur</option><option value="metronome">🎼 Métronome</option><option value="ratisseur">🧹 Ratisseur</option><option value="finisseur">🥅 Finisseur</option><option value="dribbleur">🪄 Dribbleur</option><option value="frappeur">💥 Frappeur</option><option value="top_player">⭐ Top player</option>';
      if(existing?.preferred_role)role.value=existing.preferred_role;roleWrap.appendChild(role);
      const progress=document.createElement('div');progress.className='player-rating-progress';progress.innerHTML='<div><span>Préparation de l’évaluation</span><b>0/5</b></div><span class="player-rating-progress-track"><i></i></span>';
      const updateProgress=()=>{const done=[...Object.values(values),role].filter(control=>control.value).length;progress.querySelector('b').textContent=done+'/5';progress.querySelector('i').style.width=(done*20)+'%';progress.classList.toggle('is-complete',done===5);Object.values(values).forEach(control=>control.closest('.player-rating-field')?.classList.toggle('is-filled',!!control.value));roleWrap.classList.toggle('is-filled',!!role.value);};
      [...Object.values(values),role].forEach(control=>control.addEventListener('change',updateProgress));updateProgress();
      const finalWarning=document.createElement('div');finalWarning.style.cssText='margin-top:10px;padding:10px 12px;border-radius:12px;background:#fff7d6;border:1px solid #f1c84b;color:#604500;font-weight:800';finalWarning.textContent=existing?'🔒 Cette évaluation est définitive. Seul le Super Admin peut la corriger.':'⚠️ Après validation, cette notation sera définitive et non modifiable.';
      if(existing)[...Object.values(values),role].forEach(control=>control.disabled=true);
      const send=document.createElement('button');send.textContent=existing?'🔒 Évaluation définitive':'💾 Enregistrer mon évaluation définitive';send.className='primary';send.style.cssText='width:100%;margin-top:10px';send.disabled=!!existing;
      send.onclick=async()=>{
        const payload={p_player_id:x.id,p_cardio:Number(values.cardio.value),p_dribble:Number(values.dribble.value),p_collectif:Number(values.collectif.value),p_frappe:Number(values.frappe.value),p_preferred_role:role.value};
        if(!payload.p_cardio||!payload.p_dribble||!payload.p_collectif||!payload.p_frappe||!payload.p_preferred_role)return toast('Complète les 4 critères et le rôle de prédilection.');
        send.disabled=true;send.textContent='Enregistrement…';
        const {error}=await sb.rpc('submit_player_skill_review',payload);
        if(error){send.disabled=false;send.textContent=existing?'💾 Mettre à jour mon évaluation':'💾 Enregistrer mon évaluation';return toast(error.message)}
        const avg=(payload.p_cardio+payload.p_dribble+payload.p_collectif+payload.p_frappe)/4;
        const saved={player_id:x.id,rating:avg,cardio:payload.p_cardio,dribble:payload.p_dribble,collectif:payload.p_collectif,frappe:payload.p_frappe,preferred_role:payload.p_preferred_role,updated_at:new Date().toISOString()};
        const idx=S.myRatings.findIndex(r=>r.player_id===x.id);if(idx>=0)S.myRatings[idx]=saved;else S.myRatings.push(saved);
        const {data:aggData,error:aggError}=await sb.rpc('get_player_skill_aggregates',{p_workspace_id:S.workspace.id});
        if(!aggError)S.skillAggregates=Array.isArray(aggData)?aggData:[];
        if(isAdmin()){
          const {data:reviewData,error:reviewError}=await sb.rpc('get_admin_player_skill_reviews',{p_workspace_id:S.workspace.id});
          if(!reviewError)S.skillReviews=Array.isArray(reviewData)?reviewData:[];
        }
        send.disabled=false;toast('Évaluation de '+x.name+' enregistrée 🔒 • moyenne mise à jour');
        renderPlayers();
      };
      rate.append(title,criteria,roleWrap,progress,finalWarning,send);d.appendChild(rate);
    }
    if(d.children.length>1){
      const panel=document.createElement('details'),label=document.createElement('summary');
      panel.className='panel65';
      label.textContent=S.workspaceFeatures.player_ratings_enabled?'Fiche et évaluations':'Détails du joueur';
      panel.append(label,...Array.from(d.children).filter(el=>el!==top));
      const actions65=document.createElement("div");actions65.className="row actions65";actions65.append(...top.querySelectorAll(':scope > button:not([data-player-status-action="reactivate"])'));if(actions65.children.length)panel.append(actions65);
      d.append(panel);
    }
    box.appendChild(d);
  })
}
async function ensureWorkspace(){
  if(S.workspace)return S.workspace;
  const name=$('#newWorkspace').value.trim()||'SWÉ Tournament 5/5';
  const {data:workspaceId,error}=await sb.rpc('create_organizer_workspace_trial',{p_name:name,p_organizer_type:'group'});
  if(error)throw error;
  if(!workspaceId)throw new Error('Impossible de créer l’espace.');
  S.workspace={id:workspaceId,name,role:'admin'};
  $('#workspaceSetup').classList.add('hidden');
  $('#workspaceName').textContent=name+' • Administrateur';
  return S.workspace;
}
$('#playerGroupStatus').onchange=()=>{
  const isGuest=$('#playerGroupStatus').value==='guest';
  $('#guestOfPlayer').classList.toggle('hidden',!isGuest);
};
$('#addPlayers').onclick=async()=>{
  if(isCoorg()&&!S.myPermissions.can_add_members)return toast('Tu n’es pas autorisé à ajouter des membres.');
  const btn=$('#addPlayers');
  const names=[...new Set($('#playersInput').value.split(/[,;\n]/).map(x=>x.trim()).filter(Boolean))];
  if(!names.length)return toast('Entre au moins un joueur.');
  const isMember=$('#playerGroupStatus').value!=='guest';
  const guestOf=isMember?null:($('#guestOfPlayer').value||null);
  btn.disabled=true;btn.textContent='Enregistrement…';
  try{
    const workspace=await ensureWorkspace();
    const {data:createdPlayers,error}=await sb.rpc('manager_add_workspace_players',{
      p_workspace_id:workspace.id,
      p_names:names,
      p_is_group_member:isMember,
      p_guest_of_player_id:guestOf
    });
    if(error)throw error;
    $('#playersInput').value='';
    $('#playerGroupStatus').value='member';
    $('#guestOfPlayer').value='';
    $('#guestOfPlayer').classList.add('hidden');
    if(isAdmin()){
      const {data:freshPlayers,error:playersError}=await sb.rpc('get_admin_workspace_players',{p_workspace_id:workspace.id});
      if(playersError)throw playersError;S.players=freshPlayers||[];
    }else{
      const {data:freshPlayers,error:playersError}=await sb.rpc('workspace_roster64',{p_workspace_id:workspace.id});
      if(playersError)throw playersError;S.players=freshPlayers||[];
    }
    renderPlayers();
    const createdCount=Number(createdPlayers?.created_count??names.length);
    toast(createdCount+' joueur'+(createdCount>1?'s':'')+' enregistré'+(createdCount>1?'s':'')+' ✅');
  }catch(error){toast(friendlyAuthError(error))}
  finally{btn.disabled=false;btn.textContent='Enregistrer'}
};

async function deleteTournament(t){
  if(!hasAdminOps())return toast('Tu n’es pas autorisé à supprimer un tournoi.');
  const label=t.name||((t.format==='fast_conquest'?'Fast Conquête du ':'Tournoi du ')+(t.format==='fast_conquest'?String(t.tournament_date||'').split('-').reverse().join('.'):t.tournament_date));
  if(!confirm('Supprimer définitivement « '+label+' » ?\n\nLes équipes, matchs, buts et données liées à ce tournoi seront également supprimés. Cette action est irréversible.'))return;
  const {error}=await sb.rpc('delete_tournament_admin',{p_tournament_id:t.id});
  if(error)return toast(error.message);
  if(S.activeTour===t.id)S.activeTour=null;
  await loadAll();
  toast('Tournoi supprimé ✅');
}

function seasonNameForTournament(t){
  const s=S.seasons.find(x=>x.id===t.season_id);
  return s?s.name:'Sans saison';
}



function tournamentDeadlineMs(t){
  if(!t||!t.registration_deadline)return null;
  const ms=new Date(t.registration_deadline).getTime();
  return Number.isFinite(ms)?ms:null;
}
function formatCountdown(ms){
  if(ms<=0)return 'Inscriptions terminées';
  const total=Math.floor(ms/1000);
  const d=Math.floor(total/86400);
  const hh=Math.floor((total%86400)/3600);
  const mm=Math.floor((total%3600)/60);
  const ss=total%60;
  return (d?d+'j ':'')+String(hh).padStart(2,'0')+'h '+String(mm).padStart(2,'0')+'m '+String(ss).padStart(2,'0')+'s';
}
function updateTournamentCountdowns(){
  document.querySelectorAll('[data-registration-deadline]').forEach(el=>{
    const deadline=new Date(el.dataset.registrationDeadline).getTime();
    if(!Number.isFinite(deadline)){el.textContent='⚠️ Date de clôture invalide';return}
    const ms=deadline-Date.now();
    const expired=ms<=0;
    el.textContent=expired?'⛔ Inscriptions terminées':('⏱️ Clôture dans '+formatCountdown(ms));
    el.style.fontWeight='800';
    el.style.fontSize='1.05rem';
    el.style.color=expired?'#b91c1c':'#166534';
  });
  document.querySelectorAll('[data-tournament-start]').forEach(el=>{
    const kickoff=new Date(el.dataset.tournamentStart).getTime();
    if(!Number.isFinite(kickoff)){el.textContent='Coup d’envoi à confirmer';return}
    const ms=kickoff-Date.now();
    el.textContent=ms<=0?'⚽ Le coup d’envoi est donné':'⏱️ Coup d’envoi dans '+formatCountdown(ms).replace('Inscriptions terminées','00h 00m 00s');
  });
}
if(!window.__sweDeadlineTimer){
  window.__sweDeadlineTimer=setInterval(updateTournamentCountdowns,1000);
}
function crownDedicatedReserves(t){return t?.format==='swe_crown'&&Number(t.max_players)>=35;}
function tournamentAutoPlan(count,tournament=null){
  const dedicated=crownDedicatedReserves(tournament);
  const n=Math.max(0,Math.min(dedicated?36:35,Number(count||0)));
  if(n<10)return {teams:0,pitches:0,core:0,subs:n,rule:'10 joueurs minimum pour créer 2 équipes'};
  const teams=dedicated?Math.min(6,Math.floor(n/5)):Math.floor(n/5);
  const core=teams*5;
  const subs=n-core;
  const pitches=teams<=3?1:(teams<=5?2:3);
  return {
    teams,
    pitches,
    core,
    subs,
    dedicated,
    rule:teams%2
      ?'2 buts d’écart = l’équipe dehors rentre, ou 10 min maximum'
      :'Matchs de 10 min'
  };
}

function registrationColorInfo(team){
  const hex=String(team?.color||'#64748b').toLowerCase();
  const names={
    '#111827':'Noir','#2563eb':'Bleu','#f8fafc':'Blanc','#dc2626':'Rouge',
    '#16a34a':'Vert','#eab308':'Jaune','#f97316':'Orange','#7c3aed':'Violet',
    '#ec4899':'Rose','#78350f':'Marron','#64748b':'Gris'
  };
  return {hex,label:names[hex]||'Couleur personnalisée'};
}
function registrationGuestText(reg,playerMap){
  const pl=playerMap.get(reg?.player_id);
  if(pl?.is_group_member!==false)return 'Membre du groupe';
  const hostId=reg?.registered_by_player_id||pl?.guest_of_player_id||null;
  const host=hostId?playerMap.get(hostId):null;
  return host?'Invité de '+host.name:'Invité';
}
function registrationSummaryHtml(tournamentId){
  const tournament=S.tournaments.find(t=>t.id===tournamentId);
  const regs=S.tPlayers.filter(r=>r.tournament_id===tournamentId&&r.present&&r.registration_status!=='waitlist');
  const maxPlayers=Number(tournament?.max_players||20);
  const remainingGlobal=Math.max(0,maxPlayers-regs.length);
  const tournamentTeams=S.teams.filter(t=>t.tournament_id===tournamentId);
  const teamIds=new Set(tournamentTeams.map(t=>t.id));
  const teamPlayerRows=S.teamPlayers.filter(tp=>teamIds.has(tp.team_id));
  const assignedIds=new Set(teamPlayerRows.map(tp=>tp.player_id));
  const playerMap=new Map(S.players.map(pl=>[pl.id,pl]));
  const regMap=new Map(regs.map(r=>[r.player_id,r]));

  const freeRegs=regs.filter(r=>!assignedIds.has(r.player_id));
  const freeHtml=freeRegs.length
    ? freeRegs.map(r=>{
        const pl=playerMap.get(r.player_id);
        const guest=registrationGuestText(r,playerMap);
        return '<div class="player row">'+rosterPhoto39(pl)+'<span style="flex:1">'+esc(pl?.name||'Joueur')+adminTag39(pl,tournamentId,isPlannedParticipation88(tournament,r))+
          (guest?' <span class="guest-badge">'+esc(guest)+'</span>':'')+
          '</span><span class="muted">'+(r.is_substitute?(crownDedicatedReserves(tournament)?'🟠 Remplaçant attitré':'🟠 Remplaçant commun'):'Équipe aléatoire')+'</span></div>';
      }).join('')
    : '<p class="muted">Aucun joueur en équipe aléatoire.</p>';

  const teamsHtml=tournamentTeams.length
    ? tournamentTeams.map(team=>{
        const memberRows=teamPlayerRows.filter(tp=>tp.team_id===team.id);
        const color=registrationColorInfo(team);
        const membersHtml=memberRows.length?memberRows.map(tp=>{
          const pl=playerMap.get(tp.player_id);
          const guest=registrationGuestText(regMap.get(tp.player_id),playerMap);
          return '<div class="row" style="margin-top:4px">'+rosterPhoto39(pl)+esc(pl?.name||'Joueur')+adminTag39(pl,tournamentId,isPlannedParticipation88(tournament,regMap.get(tp.player_id)))+(guest?' <span class="guest-badge">'+esc(guest)+'</span>':'')+'</div>';
        }).join(''):'<div class="muted" style="margin-top:5px">Aucun joueur</div>';
        return '<div class="player" style="margin-top:8px">'+
          '<div class="row"><span style="width:18px;height:18px;border-radius:50%;background:'+esc(color.hex)+';border:1px solid #cbd5e1;flex:0 0 auto"></span>'+
          '<b style="flex:1">'+esc(team.name||'Équipe')+'</b><span class="muted">'+memberRows.length+' joueur'+(memberRows.length>1?'s':'')+'</span></div>'+
          '<div class="muted" style="margin-top:4px">Couleur : <b>'+esc(color.label)+'</b></div>'+membersHtml+'</div>';
      }).join('')
    : '<p class="muted">Aucune équipe composée.</p>';

  return '<div class="player" style="background:#eef8f2;border:1px solid #b7dfc4"><b>📊 '+regs.length+'/'+maxPlayers+' inscrits</b><div class="muted" style="margin-top:4px"><b>'+remainingGlobal+' place'+(remainingGlobal>1?'s':'')+' restante'+(remainingGlobal>1?'s':'')+'</b> avant d’atteindre le nombre maximum défini pour ce tournoi.</div></div>'+
         '<div class="player" style="margin-top:10px;background:#f8fbf9"><b>👤 Joueurs en équipe aléatoire</b>'+freeHtml+'</div>'+
         '<div class="player" style="margin-top:10px;background:#f8fbff"><b>👥 Équipes déjà composées</b>'+teamsHtml+'</div>';
}

function appendTournamentSeasonControl(container,t){
  if(!container||!t||t.format==='league'||!hasAdminOps())return;
  const wrap=document.createElement('div');
  wrap.className='player';
  wrap.style.marginTop='10px';
  wrap.style.background='#f8fbf9';

  const currentSeason=S.seasons.find(s=>String(s.id)===String(t.season_id||''));
  wrap.innerHTML='<div><b>📅 Saison du tournoi</b><div class="muted" style="margin-top:4px">'+
    (currentSeason
      ?'Ce tournoi compte actuellement dans <b>'+esc(currentSeason.name)+'</b>. Ses buts et passes sont cumulés avec les autres tournois de cette saison.'
      :'Ce tournoi est <b>hors saison</b>. Ses buts et passes restent uniquement dans les statistiques de ce tournoi et ne sont ajoutés à aucun classement de saison.')+
    '</div></div>';

  const row=document.createElement('div');
  row.className='row';
  row.style.marginTop='8px';
  const sel=document.createElement('select');
  sel.style.flex='1';
  sel.innerHTML='<option value="">Hors saison — statistiques du tournoi uniquement</option>'+
    S.seasons.map(s=>'<option value="'+s.id+'">'+esc(s.name)+(s.is_active?' • active':'')+'</option>').join('');
  sel.value=t.season_id||'';

  const save=document.createElement('button');
  save.type='button';
  save.className='primary';

  save.textContent='💾 Enregistrer la saison';
  save.onclick=async()=>{
    const newSeasonId=sel.value||null;
    if(String(newSeasonId||'')===String(t.season_id||''))return toast('Aucun changement de saison.');
    save.disabled=true;
    const {error}=await sb.from('tournaments').update({season_id:newSeasonId}).eq('id',t.id);
    if(error){save.disabled=false;return toast(error.message)}
    await loadAll();
    setView('tournaments');
    toast(newSeasonId?'Tournoi ajouté à la saison ✅':'Tournoi retiré de la saison ✅');
  };
  row.append(sel,save);
  wrap.appendChild(row);
  container.appendChild(wrap);
}


// Edition des saisons : le nom change, jamais l'identifiant ni les tournois.
let seasonEdit92=null;
const seasonBusy92=new Set();
function seasonNameConflict92(name,seasonId,seasons){
 const normalize=value=>String(value||'').trim().replace(/\s+/g,' ').normalize('NFC').toLocaleLowerCase('fr');
 return seasons.some(s=>s.id!==seasonId&&normalize(s.name)===normalize(name));
}
function renderSeasonManagement(){
 const card=$('#seasonAdminCard');if(!card)return;
 let list=$('#seasonManagementList');
 if(!list){list=document.createElement('div');list.id='seasonManagementList';card.append(list);}
 list.replaceChildren();
 if(!isAdmin()){seasonEdit92=null;return;}
 const workspaceId=S.workspace?.id;
 if(!workspaceId)return;
 const seasons=S.seasons||[];
 if(seasonEdit92&&(seasonEdit92.workspaceId!==workspaceId||!seasons.some(s=>s.id===seasonEdit92.seasonId)))seasonEdit92=null;
 const heading=document.createElement('h3');heading.className='season-manager-heading92';heading.textContent='Saisons du groupe';list.append(heading);
 const intro=document.createElement('p');intro.className='muted season-manager-intro92';intro.textContent='Renomme une saison sans modifier ses résultats. La suppression conserve les tournois, mais les retire du classement de cette saison.';list.append(intro);
 if(!seasons.length){const empty=document.createElement('p');empty.className='muted';empty.textContent='Aucune saison. Crée ta première saison.';list.append(empty);return;}
 const dateLabel=value=>{if(!value)return '';const parts=String(value).slice(0,10).split('-');return parts.length===3?parts.reverse().join('/'):String(value);};
 const action=(label,cls)=>{const b=document.createElement('button');b.type='button';b.className=cls||'';b.textContent=label;return b;};
 for(const season of seasons){
  const key=workspaceId+'|'+season.id,pending=seasonBusy92.has(key);
  const count=(S.tournaments||[]).filter(t=>String(t.season_id)===String(season.id)).length;
  const row=document.createElement('article');row.className='season-manager-row92';
  const info=document.createElement('div');info.className='season-manager-info92';
  const label=document.createElement('b');label.className='season-manager-title92';label.textContent=season.name;
  const tag=document.createElement('span');tag.className='season-manager-tag92'+(season.is_active?' active':'');tag.textContent=season.is_active?'En cours':'Archivée';
  const dates=[dateLabel(season.starts_on),dateLabel(season.ends_on)].filter(Boolean).join(' → ');
  const details=document.createElement('p');details.className='muted season-manager-meta92';details.textContent=count+' tournoi'+(count>1?'s':'')+(dates?' · '+dates:'');
  info.append(label,tag,details);row.append(info);
  const controls=document.createElement('div');controls.className='season-manager-actions92';
  const edit=action('✏️ Renommer'),del=action('Supprimer','danger');
  edit.disabled=pending;del.disabled=pending;
  edit.onclick=()=>{
   if(!isAdmin()||S.workspace?.id!==workspaceId||seasonBusy92.has(key))return;
   seasonEdit92={workspaceId,seasonId:season.id,originalName:season.name,draft:season.name,error:''};
   renderSeasonManagement();
   const input=$('#seasonRenameInput92');input?.focus();input?.select();
  };
  del.onclick=async()=>{
   if(!isAdmin()||S.workspace?.id!==workspaceId||seasonBusy92.has(key))return;
   const note=count?count+' tournoi(s) seront conservés, avec leurs matchs et résultats. Ils passeront hors saison.':'Aucun tournoi associé.';
   const activeNote=season.is_active?'\n\nAttention : cette saison est en cours.':'';
   if(!confirm('Supprimer définitivement la saison « '+season.name+' » ?\n\n'+note+activeNote))return;
   seasonBusy92.add(key);renderSeasonManagement();
   try{
    const {data,error}=await sb.from('seasons').delete().eq('id',season.id).eq('workspace_id',workspaceId).eq('name',season.name).select('id');
    if(error)throw error;if(!data?.length)throw new Error('Suppression refusée ou saison modifiée. Actualise la page.');
    if(seasonEdit92?.workspaceId===workspaceId&&seasonEdit92?.seasonId===season.id)seasonEdit92=null;
    if(S.workspace?.id===workspaceId){toast('Saison supprimée. Les tournois et résultats sont conservés.');await loadAll();}
   }catch(e){toast(e.message||'Impossible de supprimer la saison.');}
   finally{seasonBusy92.delete(key);if(S.workspace?.id===workspaceId)renderSeasonManagement();}
  };
  controls.append(edit,del);row.append(controls);
  if(seasonEdit92?.seasonId===season.id&&seasonEdit92.workspaceId===workspaceId){
   const state=seasonEdit92;
   const editor=document.createElement('form');editor.className='season-manager-editor92';
   const field=document.createElement('label');field.htmlFor='seasonRenameInput92';field.textContent='Nouveau nom de la saison';
   const input=document.createElement('input');input.id='seasonRenameInput92';input.type='text';input.value=state.draft;input.required=true;input.autocomplete='off';input.disabled=pending;
   const errorEl=document.createElement('p');errorEl.className='season-manager-error92';errorEl.setAttribute('role','alert');errorEl.textContent=state.error||'';
   input.oninput=()=>{state.draft=input.value;state.error='';errorEl.textContent='';};
   const buttons=document.createElement('div');buttons.className='season-manager-actions92';
   const save=action(pending?'Enregistrement…':'Enregistrer','primary');save.type='submit';save.disabled=pending;
   const cancel=action('Annuler');cancel.disabled=pending;cancel.onclick=()=>{seasonEdit92=null;renderSeasonManagement();};
   buttons.append(save,cancel);field.append(input);editor.append(field,errorEl,buttons);row.append(editor);
   edit.disabled=true;del.disabled=true;
   editor.onsubmit=async event=>{
    event.preventDefault();
    if(!isAdmin()||S.workspace?.id!==workspaceId||seasonBusy92.has(key)||seasonEdit92!==state)return;
    const name=input.value.trim();
    const showError=message=>{state.error=message;errorEl.textContent=message;};
    if(!name){showError('Indique un nom de saison.');input.focus();return;}
    if(seasonNameConflict92(name,season.id,S.seasons||[])){showError('Une saison porte déjà ce nom.');input.focus();return;}
    if(name===state.originalName){seasonEdit92=null;renderSeasonManagement();return;}
    seasonBusy92.add(key);state.draft=name;state.error='';renderSeasonManagement();
    try{
     const {data,error}=await sb.from('seasons').update({name}).eq('id',season.id).eq('workspace_id',workspaceId).eq('name',state.originalName).select('id,name');
     if(error)throw error;
     if(!data?.length)throw new Error('Modification refusée ou saison modifiée entre-temps. Annule puis réessaie.');
     if(seasonEdit92===state)seasonEdit92=null;
     if(S.workspace?.id===workspaceId){toast('Nom de la saison enregistré.');await loadAll();}
    }catch(e){state.error=e.message||'Impossible de renommer la saison.';}
    finally{seasonBusy92.delete(key);if(S.workspace?.id===workspaceId)renderSeasonManagement();}
   };
  }
  list.append(row);
 }
}

function coolerPaymentActive(t){return t?.third_half_active===true;}
function coolerPaymentRequired(t){return coolerPaymentActive(t)&&t.cooler_required===true;}
function revolutConfiguredExtras(t){return t.revolut_extras??[300,500,1000];}
function revolutChoices(t){
  if(!coolerPaymentActive(t))return [0];
  return [...(coolerPaymentRequired(t)?[]:[0]),...revolutConfiguredExtras(t)];
}
function revolutUrl(link,cents){
  if(!/^https:\/\/revolut\.me\/[a-zA-Z0-9_-]+\/?$/.test(link))throw Error('Indique ton lien personnel https://revolut.me/… sans montant.');
  return link+'?currency=EUR&amount='+cents;
}
function revolutEditor(parent,provider,link,fee,t,isCoolerActive=()=>coolerPaymentActive(t)){
  const panel=document.createElement('div');
  panel.style.cssText='padding:14px;margin:12px 0;border:1px solid #b8ddd3;border-radius:12px;background:#f3fbf8;color:#123a34';
  panel.innerHTML='<b>💳 Boutons Revolut</b><p>Indique les contributions à la glacière, séparées par des espaces. Les totaux ci-dessous incluent la place.</p><label>Contributions en euros<input type="text" placeholder="3 5 10" autocomplete="off"></label><div style="display:flex;flex-wrap:wrap;gap:8px;margin:10px 0" aria-live="polite"></div><small>Chaque bouton utilise ton lien personnel. Les réglages enregistrés seront repris à la création des prochains tournois.</small>';
  parent.append(panel);
  const input=panel.querySelector('input'),out=panel.querySelector('div'),label=panel.querySelector('label'),description=panel.querySelector('p');
  input.value=revolutConfiguredExtras(t).filter(n=>n>0).map(n=>String(n/100).replace('.',',')).join(' ');
  function read(){
    const values=input.value.trim().split(/\s+/).filter(Boolean).map(v=>/^\d+([.,]\d{1,2})?$/.test(v)?Math.round(Number(v.replace(',','.'))*100):0);
    if(values.some(v=>v<=0||v>100000)||new Set(values).size!==values.length)throw Error('Indique des montants différents de 0,01 à 1 000 €, séparés par des espaces.');
    return values.sort((a,b)=>a-b);
  }
  function preview(){
    panel.hidden=provider.value!=='Revolut';
    out.replaceChildren();
    try{
      const active=isCoolerActive();
      const required=active&&(provider.id==='tourAdminPaymentProvider'?$('#cooler75').value==='required':coolerPaymentRequired(t));
      label.hidden=!active;label.style.display=active?'':'none';input.disabled=!active;
      description.textContent=active?'Indique les contributions à la glacière, séparées par des espaces. Les totaux ci-dessous incluent la place.':'Glacière désactivée : seul le prix du tournoi est demandé.';
      for(const n of active?[...(required?[]:[0]),...read()]:[0]){
        const price=fee()+n,chip=document.createElement('span');
        chip.style.cssText='background:#155c53;color:white;padding:7px 12px;border-radius:8px;font-weight:bold';
        chip.textContent=(price/100).toLocaleString('fr-FR')+' €';
        out.append(chip);
      }
    }catch(err){out.textContent=err.message}
  }
  provider.addEventListener('change',preview);
  input.oninput=preview;preview();
  return {preview,save(){
    if(provider.value!=='Revolut')return {};
    if(link.value.trim())revolutUrl(link.value.trim(),0);
    return {revolut_extras:isCoolerActive()?read():revolutConfiguredExtras(t)};
  }};
}
function initRevolutDefaults(workspace){
  const link=$('#tourAdminPaymentLink'),provider=$('#tourAdminPaymentProvider'),enabled=$('#tourAdminPaymentLinkEnabled'),price=$('#tourEntryFee');
  if(!link||!price||link.sweWorkspace===workspace)return;
  const saved=S.tournaments.filter(t=>t.revolut_saved_at).sort((a,b)=>b.revolut_saved_at.localeCompare(a.revolut_saved_at))[0];
  link.sweWorkspace=workspace;
  provider.value=saved?.admin_payment_provider||'Revolut';
  link.value=saved?.admin_payment_link||'';
  enabled.checked=!!saved?.admin_payment_link_enabled;
  link.swePanel?.remove();
  const slot=document.createElement('div');link.swePanel=slot;link.closest('.player').append(slot);
  link.sweEditor=revolutEditor(slot,provider,link,()=>Math.round(Number(price.value)*100),saved||{},()=>!!S.workspaceFeatures.third_half_enabled&&!!$('#tourThirdHalfActive')?.checked);
  if(link.previewListener)price.removeEventListener('input',link.previewListener);
  link.previewListener=link.sweEditor.preview;
  price.addEventListener('input',link.previewListener);$('#cooler75').onchange=link.previewListener;
  refreshTournamentThirdHalfSetup();
}

function tournamentInterrupted(t){
  return t?.rotation_state?.completion_reason==='interrupted_no_winner';
}
function excludeUnplayedFixtures(matches,tournaments){
  const interrupted=new Set(tournaments.filter(tournamentInterrupted).map(t=>t.id));
  return matches.filter(m=>m.status==='finished'||!interrupted.has(m.tournament_id));
}

function interruptedFinishButton(t){
  const button=document.createElement('button');
  button.type='button';
  button.className='primary';
  button.textContent='Clôturer sans vainqueur';
  button.onclick=async()=>{
    if(button.disabled||!confirm('Clôturer « '+t.name+' » sans vainqueur ?\n\nSeuls les matchs terminés compteront dans les statistiques. Le suivi en direct indiquera que le tournoi a été interrompu. Aucun trophée ne sera attribué.'))return;
    button.disabled=true;
    try{
      const {error}=await sb.rpc('finish_interrupted_conquest',{p_tournament_id:t.id});
      if(error)throw error;
      if(S.activeTour===t.id)S.activeTour=null;
      await loadAll();
      toast('Tournoi clôturé sans vainqueur. Statistiques conservées.');
    }catch(error){
      toast(error.message||'Vérifie la connexion et réessaie.');
    }finally{button.disabled=false;}
  };
  return button;
}

function renderTournaments(){
  // V40.02 : l'éditeur de tournoi est protégé des synchronisations automatiques.
  renderSeasonManagement();
  const ss=$('#seasonSelect');
  ss.innerHTML='<option value="">Sans saison</option>'+S.seasons.map(s=>'<option value="'+s.id+'">'+esc(s.name)+'</option>').join('');
  const box=$('#tournamentList');box.innerHTML='';

  const tournamentOnly=S.tournaments.filter(t=>t.format!=='league');
  const isArchivedTournament=t=>t.status==='finished';
  const selectedTournament=tournamentOnly.find(t=>t.id===S.activeTour);
  // Garder les archives accessibles même lorsqu’un tournoi actif est sélectionné.
  const current=selectedTournament&&!isArchivedTournament(selectedTournament)
    ?[selectedTournament]
    :tournamentOnly.filter(t=>!isArchivedTournament(t));
  const finished=tournamentOnly.filter(isArchivedTournament);

  if(!current.length){
    const empty=document.createElement('p');empty.className='muted';empty.textContent='Aucun tournoi en cours.';box.appendChild(empty);
  }
  current.forEach(t=>{
    const d=document.createElement('div');d.className='player tournament-current-card';
    // Keep each existing/test tournament card tied to its own saved format.
    if(window.SWE_FORMAT_THEMES?.[t.format])d.dataset.sweFormat=t.format;
    const top=document.createElement('div');top.className='tournament-current-head';
    const pitchLabels=(t.reserved_pitch_ids||[]).map(id=>pitchName(id)).filter(Boolean);
    const venueLabel=pitchLabels.length?(complexLabel(t.complex_id)+' • '+pitchLabels.join(', ')):(t.venue||'Terrains non renseignés');
    const priceLabel=(Number(t.entry_fee_cents||0)/100).toLocaleString('fr-FR',{minimumFractionDigits:0,maximumFractionDigits:2})+' €';
    const generatedInfo=t.generated_team_count
      ? t.generated_team_count+' équipes • '+(t.recommended_pitch_count||1)+' terrain'+((t.recommended_pitch_count||1)>1?'s':'')+' • '+(t.odd_team_rotation_rule?'Règle 2 buts d’écart / 10 min':'Matchs de 10 min')
      : 'Équipes non générées';
    top.innerHTML='<div><div class="tournament-current-name">'+esc(t.name||((t.format==='fast_conquest'?'Fast Conquête du ':'Tournoi du ')+(t.format==='fast_conquest'?String(t.tournament_date||'').split('-').reverse().join('.'):t.tournament_date)))+'</div>'+
      '<div class="tournament-badges"><span class="tournament-badge">📅 '+esc(t.tournament_date)+'</span><span class="tournament-badge">⚽ '+esc(formatLabel(t))+'</span><span class="tournament-badge">🏆 '+esc(seasonNameForTournament(t))+'</span></div>'+
      '<div class="tournament-info-grid">'+
        '<div class="tournament-info-item"><span class="tournament-info-label">Lieu / terrains</span><span class="tournament-info-value">📍 '+esc(venueLabel)+'</span></div>'+
        '<div class="tournament-info-item"><span class="tournament-info-label">Horaire & prix</span><span class="tournament-info-value">🕘 '+esc(t.start_time?String(t.start_time).slice(0,5):'Non renseignée')+' • 💶 '+esc(priceLabel)+'</span></div>'+
        '<div class="tournament-info-item"><span class="tournament-info-label">Organisation</span><span class="tournament-info-value">⚙️ '+esc(generatedInfo)+'</span></div>'+
        '<div class="tournament-info-item"><span class="tournament-info-label">Réservation</span><span class="tournament-info-value">'+esc(t.reservation_reference||'Non renseignée')+'</span></div>'+
      '</div>'+
      (t.registration_deadline?'<div class="tournament-info-item" style="margin-top:8px"><span class="tournament-info-label">Clôture des inscriptions</span><div data-registration-deadline="'+esc(t.registration_deadline)+'"></div><span class="tournament-info-value">Prévue la veille à 17h'+(Number(t.registration_extension_hours||0)===3?' • prolongation +3h':'')+'</span></div>':'')+
      '</div>';
    const open=document.createElement('button');open.textContent=t.id===S.activeTour?'Actif':'Ouvrir';if(t.id===S.activeTour)open.className='green';
    open.onclick=async()=>{S.activeTour=t.id;await loadTournament();renderAll();toast('Tournoi sélectionné')};
    top.appendChild(open);
    if(hasAdminOps()){
      const rename=document.createElement('button');
      rename.type='button';
      rename.textContent='✎ Renommer';
      rename.onclick=()=>{
        const dialog=document.createElement('dialog');
        dialog.className='modal81';
        dialog.setAttribute('aria-labelledby','title85');
        dialog.innerHTML='<form><small>SWÉ · TOURNOI</small><h2 id="title85">Renommer le tournoi</h2><label>Nom du tournoi<input required maxlength="120" autocomplete="off" placeholder="Ex. SWÉ de Noël"></label><p>Le lien et les inscriptions restent identiques.</p><p role="alert"></p><div class="ops81"><button type="button">Annuler</button><button type="submit" class="primary">Enregistrer</button></div></form>';
        const input=dialog.querySelector('input'),submit=dialog.querySelector('[type=submit]'),cancel=dialog.querySelector('[type=button]');
        input.value=t.name||'';
        cancel.onclick=()=>dialog.close();
        dialog.oncancel=e=>{if(submit.disabled)e.preventDefault()};
        dialog.onclose=()=>dialog.remove();
        dialog.querySelector('form').onsubmit=async e=>{
          e.preventDefault();
          if(submit.disabled)return;
          const name=input.value.trim();
          const msg=dialog.querySelector('[role=alert]');
          if(!name){msg.textContent='Indique un nom pour le tournoi.';input.focus();return}
          if(name===t.name){dialog.close();return}
          submit.disabled=cancel.disabled=input.disabled=true;
          try{
            let query=sb.from('tournaments').update({name}).eq('id',t.id).neq('format','league').neq('status','finished');
            query=t.name==null?query.is('name',null):query.eq('name',t.name);
            const {data,error}=await query.select('id,name').maybeSingle();
            if(error)throw error;
            if(!data)throw Error('Modification impossible. Actualise la page et vérifie tes droits.');
            t.name=data.name;
            dialog.close();
            renderAll();
            toast('Nom du tournoi enregistré');
          }catch(err){
            msg.textContent=err.message;
            submit.disabled=cancel.disabled=input.disabled=false;
          }
        };
        document.body.append(dialog);
        dialog.showModal();
        input.select();
      };
      top.append(rename);
    }
    const waShare=document.createElement('button');waShare.textContent='🟢 Partager WhatsApp';waShare.onclick=()=>{const front='https://swetournament.fr/?swe='+encodeURIComponent(t.id);const mode=t.discovery_mode==='public'?'inscriptions directes':t.discovery_mode==='request'?'participation sur demande':'accès par lien';const msg='⚽ '+(t.name||'Nouveau Swé')+' • '+t.tournament_date+(t.start_time?' à '+String(t.start_time).slice(0,5):'')+'\n📍 '+(t.venue||'Lieu à confirmer')+'\n'+mode+'\n👉 '+front;window.open('https://wa.me/?text='+encodeURIComponent(msg),'_blank','noopener');};top.appendChild(waShare);
    if(S.organizerSettings?.whatsapp_group_url){const wg=document.createElement('button');wg.textContent='💬 Groupe WhatsApp';wg.onclick=()=>window.open(S.organizerSettings.whatsapp_group_url,'_blank','noopener');top.appendChild(wg);}
    d.appendChild(top);

    if(hasAdminOps()){
      const reg=document.createElement('div');reg.className='player tournament-admin-block';reg.style.marginTop='12px';
      reg.dataset.tournamentAdminFlow='';
      const confirmed=S.activeTour===t.id?S.tPlayers.filter(x=>x.registration_status!=='waitlist'&&x.present).length:null;
      reg.innerHTML='<div class="tournament-action-heading"><span class="tournament-step-number">1</span><div><h3>👥 Inscriptions</h3><p>Capacité, accès et visibilité</p></div></div><div class="row"><span style="flex:1"><b>Inscriptions : '+(t.registration_open?'🟢 ouvertes':'🔴 fermées')+'</b><div class="muted">Maximum '+(t.max_players||20)+' joueurs'+(confirmed!==null?' • '+confirmed+' confirmé'+(confirmed>1?'s':''):'')+'</div></span></div>';
      const row=document.createElement('div');row.className='row';row.style.marginTop='8px';
      const max=document.createElement('input');max.type='number';max.min='10';max.max=String(workspaceTournamentPlayerCap(t.format));max.value=Math.min(workspaceTournamentPlayerCap(t.format),Number(t.max_players)||workspaceTournamentPlayerCap(t.format));max.style.maxWidth='105px';
      const toggle=document.createElement('button');toggle.textContent=t.registration_open?'Fermer les inscriptions':'Ouvrir les inscriptions';toggle.className=t.registration_open?'danger':'primary';
      const saveMax=document.createElement('button');saveMax.textContent='Modifier places';
      toggle.onclick=async()=>{const {error}=await sb.from('tournaments').update({registration_open:!t.registration_open}).eq('id',t.id);if(error)return toast(error.message);await loadAll();toast(!t.registration_open?'Inscriptions ouvertes ✅':'Inscriptions fermées')};
      saveMax.onclick=async()=>{const n=Math.max(10,Math.min(workspaceTournamentPlayerCap(t.format),Number(max.value)||workspaceTournamentPlayerCap(t.format)));const {error}=await sb.from('tournaments').update({max_players:n}).eq('id',t.id);if(error)return toast(error.message);await loadAll();toast('Nombre de places mis à jour ✅')};
      row.append(max,saveMax,toggle);
      if(t.format!=='league'&&Number(t.registration_extension_hours||0)<3){
        const extend=document.createElement('button');
        extend.type='button';
        extend.textContent='+3h inscriptions';
        extend.title='Disponible une seule fois si le nombre maximum d’inscrits n’est pas atteint.';
        extend.onclick=async()=>{
          extend.disabled=true;
          const {data,error}=await sb.rpc('extend_tournament_registration_3h',{p_tournament_id:t.id});
          if(error){extend.disabled=false;return toast(error.message)}
          await loadAll();
          toast('Inscriptions prolongées de 3 heures ✅');
        };
        row.appendChild(extend);
      }
      reg.appendChild(row);
      const discovery=document.createElement('div');discovery.className='tournament-discovery-admin';discovery.style.marginTop='10px';
      const dm=document.createElement('select');dm.innerHTML='<option value="unlisted">Non répertorié</option><option value="request">Sur demande</option><option value="public">Public • inscription directe</option>';dm.value=t.discovery_mode||'unlisted';
      const ext=document.createElement('label');ext.className='row';ext.style.gap='6px';const extCb=document.createElement('input');extCb.type='checkbox';extCb.style.width='auto';extCb.checked=!!t.allow_external_players;ext.append(extCb,document.createTextNode('Joueurs externes'));
      const pay=document.createElement('label');pay.className='row';pay.style.gap='6px';const payCb=document.createElement('input');payCb.type='checkbox';payCb.style.width='auto';payCb.checked=!!t.external_payment_required;payCb.disabled=!S.organizerSettings?.external_payment_ready;pay.append(payCb,document.createTextNode('Paiement externe requis'));
      const online=document.createElement('label');online.className='row';const onlineCb=document.createElement('input');onlineCb.type='checkbox';onlineCb.style.width='auto';onlineCb.checked=!!t.online_payment_enabled;onlineCb.disabled=!S.organizerSettings?.external_payment_ready;online.append(onlineCb,document.createTextNode('💳 Collecte en ligne'));const third=document.createElement('label');third.className='row';const thirdCb=document.createElement('input');thirdCb.type='checkbox';thirdCb.style.width='auto';thirdCb.checked=!!t.third_half_active;thirdCb.disabled=!S.workspaceFeatures.third_half_enabled;third.append(thirdCb,document.createTextNode('🧊 Glacière'));const saveDiscovery=document.createElement('button');saveDiscovery.textContent='Enregistrer les options';saveDiscovery.onclick=async()=>{if(dm.value!=='unlisted'&&!extCb.checked)return toast('Active les joueurs externes pour rendre ce Swé visible.');if(payCb.checked&&Number(t.entry_fee_cents||0)<=0)return toast('Indique d’abord un prix par participant.');const {error}=await sb.from('tournaments').update({discovery_mode:dm.value,allow_external_players:extCb.checked,external_payment_required:payCb.checked&&!!S.organizerSettings?.external_payment_ready,online_payment_enabled:onlineCb.checked&&!!S.organizerSettings?.external_payment_ready,third_half_active:thirdCb.checked&&!!S.workspaceFeatures.third_half_enabled,cooler_required:thirdCb.checked&&!!S.workspaceFeatures.third_half_enabled&&!!t.cooler_required}).eq('id',t.id);if(error)return toast(error.message);await loadAll();toast('Visibilité du Swé mise à jour ✅');};
      discovery.append(dm,ext,pay,online,third,saveDiscovery);reg.appendChild(discovery);

      const adminPayment=document.createElement('section');adminPayment.className='tournament-action-section';adminPayment.innerHTML='<div class="tournament-action-heading"><span class="tournament-step-number">2</span><div><h3>💳 Paiement et boutons Revolut</h3><p>Tarifs et lien de participation</p></div></div><div class="grid g2"><label><b>Solution</b><select data-admin-payment-provider><option value="">Choisir…</option>'+['Revolut','PayPal','Lydia','Autre'].map(x=>'<option value="'+x+'" '+(t.admin_payment_provider===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label><b>Ton lien HTTPS</b><input data-admin-payment-link type="url" maxlength="500" placeholder="https://..." value="'+esc(t.admin_payment_link||'')+'"></label></div><label class="row" style="justify-content:flex-start;margin-top:10px"><input data-admin-payment-enabled type="checkbox" style="width:auto" '+(t.admin_payment_link_enabled?'checked':'')+'><span><b>Afficher aux inscrits</b><div class="muted">Les paiements arrivent directement sur ton compte.</div></span></label><button type="button" class="primary" style="margin-top:10px" data-save-admin-payment>Enregistrer les réglages</button>';
      const editor=revolutEditor(adminPayment,adminPayment.querySelector('[data-admin-payment-provider]'),adminPayment.querySelector('[data-admin-payment-link]'),()=>Number(t.entry_fee_cents||0),t);
      adminPayment.append(adminPayment.querySelector('[data-save-admin-payment]'));
      adminPayment.querySelector('[data-save-admin-payment]').onclick=async e=>{const b=e.currentTarget,provider=adminPayment.querySelector('[data-admin-payment-provider]').value||null,link=adminPayment.querySelector('[data-admin-payment-link]').value.trim()||null,enabled=adminPayment.querySelector('[data-admin-payment-enabled]').checked;if(enabled&&(!provider||!link))return toast('Choisis Revolut (ou une autre solution) et ajoute ton lien HTTPS avant de l’afficher.');b.disabled=true;b.textContent='Enregistrement…';let config;try{config=editor.save()}catch(err){b.disabled=false;b.textContent='Enregistrer les réglages';return toast(err.message)}const {error}=await sb.from('tournaments').update({...config,revolut_saved_at:new Date().toISOString(),admin_payment_provider:provider,admin_payment_link:link,admin_payment_link_enabled:enabled}).eq('id',t.id);b.disabled=false;b.textContent='Enregistrer les réglages';if(error)return toast(error.message);$('#tourAdminPaymentLink').sweWorkspace=null;await loadAll();toast('Réglages enregistrés ✅');};
      reg.appendChild(adminPayment);
      if(isAdmin()){
        const desk=document.createElement('section');
        desk.className='player';desk.style.marginTop='12px';reg.appendChild(desk);
        window.sweMountTournamentPaymentReview(desk,t,true);
      }


      const assignment=(S.thirdHalfAssignments||[]).find(x=>String(x.tournament_id)===String(t.id))||{};
      const registeredIds=new Set([...(assignment.registered_player_ids||[]),...(S.thirdHalfRegistrations||[]).filter(row=>String(row.tournament_id)===String(t.id)).map(row=>row.player_id),...(String(currentTour()?.id)===String(t.id)?(S.tPlayers||[]).filter(row=>row.present&&row.registration_status!=='cancelled').map(row=>row.player_id):[])].map(String));
      const candidates=(S.players||[]).filter(p=>p.active!==false).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'fr'));
      const assignmentOptions=(selected,empty)=>'<option value="">'+empty+'</option>'+candidates.map(p=>'<option value="'+esc(p.id)+'" '+(String(p.id)===String(selected||'')?'selected':'')+'>'+esc(p.name)+' • '+(p.is_group_member===false?'Non-membre':'Membre du groupe')+'</option>').join('');
      const paymentCandidates=candidates.filter(p=>registeredIds.has(String(p.id))||String(p.id)===String(assignment.payment_player_id||''));
      const paymentOptions='<option value="">Choisir un inscrit</option>'+paymentCandidates.map(p=>'<option value="'+esc(p.id)+'" '+(String(p.id)===String(assignment.payment_player_id||'')?'selected':'')+'>'+esc(p.name)+' • Inscrit</option>').join('');
      const coolerAssignments=document.createElement('section');coolerAssignments.className='tournament-action-section tournament-cooler-assignments'+(thirdCb.checked?'':' hidden');coolerAssignments.dataset.tournamentSection='cooler';
      coolerAssignments.innerHTML='<div class="tournament-action-heading"><span class="tournament-step-number">3</span><div><h3>🧊 Glacière &amp; 3e mi-temps</h3><p>Organiser la glacière</p></div></div><div class="muted tournament-section-help">Trois rôles distincts. Les responsables du matériel peuvent être membres ou non-membres ; le responsable du lien doit être inscrit au tournoi.</div><div class="grid g3 tournament-cooler-role-grid"><label><b>1. Qui apporte la glacière ?</b><select data-admin-cooler-player>'+assignmentOptions(assignment.cooler_player_id,'Choisir une personne')+'</select></label><label><b>2. Qui apporte les glaçons ?</b><select data-admin-ice-player>'+assignmentOptions(assignment.ice_player_id,'Choisir une personne')+'</select></label><label><b>3. Qui met son lien de paiement ?</b><select data-admin-payment-player>'+paymentOptions+'</select></label></div><div data-admin-cooler-payment-note class="readonly-note"></div><div class="player" style="margin-top:12px"><b>⭐ Ton apport personnel</b><p class="muted" style="margin:4px 0 8px">Il sera affiché dans le Top donateurs du lien d’inscription.</p><div class="grid g3"><label><span class="muted">Nature</span><select data-admin-contribution-mode><option value="supplies">Apport matériel</option><option value="money">Participation financière</option></select></label><label data-admin-contribution-money><span class="muted">Montant</span><select data-admin-contribution-amount><option value="50">0,50 €</option><option value="100">1,00 €</option><option value="150">1,50 €</option><option value="200">2,00 €</option><option value="250">2,50 €</option><option value="300">3,00 €</option><option value="350">3,50 €</option><option value="400">4,00 €</option><option value="450">4,50 €</option><option value="500">5,00 €</option></select></label><label data-admin-contribution-supplies><span class="muted">Ce que tu apportes</span><select data-admin-contribution-item><option value="cooler">Une glacière</option><option value="ice">Des glaçons</option><option value="beers_3">3 bières</option><option value="beers_5">5 bières</option><option value="beers_6">6 bières</option><option value="ti_punch">Du ti-punch</option><option value="fruits">Des fruits</option><option value="cups">Des gobelets</option><option value="soft_drinks">Boissons sans alcool</option><option value="snacks">Snacks / apéritif</option><option value="other">Autre apport</option></select></label></div><button type="button" style="margin-top:8px" data-save-admin-contribution>Enregistrer mon apport</button><p class="muted" style="margin:8px 0 0;font-style:italic">« Ce n’est pas le montant qui fait la 3e mi-temps, c’est chaque apport qui permet de partager un bon moment dans de bonnes conditions. »</p></div><div class="tournament-cooler-rules">🔒 Lien HTTPS personnel, partagé uniquement après activation par son responsable · maximum 5 € par personne · aucun fonds géré par SWÉ.</div><button type="button" class="primary" data-save-third-half-assignments>Enregistrer les 3 affectations</button>';
      const coolerSelect=coolerAssignments.querySelector('[data-admin-cooler-player]'),iceSelect=coolerAssignments.querySelector('[data-admin-ice-player]'),paymentSelect=coolerAssignments.querySelector('[data-admin-payment-player]'),paymentNote=coolerAssignments.querySelector('[data-admin-cooler-payment-note]');
      const updatePaymentNote=()=>{const id=paymentSelect.value;if(!id){paymentNote.textContent='Le lien reste désactivé tant qu’aucun inscrit responsable n’est choisi.';return;}const name=candidates.find(p=>String(p.id)===String(id))?.name||'Cette personne';paymentNote.innerHTML='✅ <b>'+esc(name)+'</b> est inscrit : il pourra renseigner puis activer son propre lien HTTPS depuis son parcours joueur.';};
      paymentSelect.onchange=updatePaymentNote;updatePaymentNote();
      const adminContributionMode=coolerAssignments.querySelector('[data-admin-contribution-mode]'),adminContributionAmount=coolerAssignments.querySelector('[data-admin-contribution-amount]'),adminContributionItem=coolerAssignments.querySelector('[data-admin-contribution-item]'),adminContributionMoney=coolerAssignments.querySelector('[data-admin-contribution-money]'),adminContributionSupplies=coolerAssignments.querySelector('[data-admin-contribution-supplies]');
      adminContributionMode.value=assignment.admin_contribution_mode||'supplies';adminContributionAmount.value=String(assignment.admin_contribution_amount_cents||50);adminContributionItem.value=assignment.admin_contribution_item||'beers_3';
      const updateAdminContributionFields=()=>{const money=adminContributionMode.value==='money';adminContributionMoney.classList.toggle('hidden',!money);adminContributionSupplies.classList.toggle('hidden',money);};adminContributionMode.onchange=updateAdminContributionFields;updateAdminContributionFields();
      coolerAssignments.querySelector('[data-save-admin-contribution]').onclick=async e=>{const b=e.currentTarget;b.disabled=true;b.textContent='Enregistrement…';const money=adminContributionMode.value==='money';const {error}=await sb.rpc('admin_save_third_half_admin_contribution_v1',{p_tournament_id:t.id,p_mode:adminContributionMode.value,p_amount_cents:money?Number(adminContributionAmount.value):0,p_item:money?null:adminContributionItem.value});b.disabled=false;b.textContent='Enregistrer mon apport';if(error)return toast(error.message);await loadAll();toast('Ton apport apparaît maintenant dans le Top donateurs ✅');};
      coolerAssignments.querySelector('[data-save-third-half-assignments]').onclick=async e=>{const b=e.currentTarget;if(paymentSelect.value&&!registeredIds.has(String(paymentSelect.value)))return toast('Le responsable du lien doit être inscrit au tournoi.');b.disabled=true;b.textContent='Enregistrement…';const {data,error}=await sb.rpc('admin_save_third_half_assignments_v2',{p_tournament_id:t.id,p_payment_player_id:paymentSelect.value||null,p_cooler_player_id:coolerSelect.value||null,p_ice_player_id:iceSelect.value||null});if(error){b.disabled=false;b.textContent='Enregistrer les 3 affectations';return toast(error.message)}await loadAll();toast(data?.payment_responsible_registered?'Les 3 affectations sont enregistrées ✅':'Organisation enregistrée ✅');};
      thirdCb.onchange=()=>coolerAssignments.classList.toggle('hidden',!thirdCb.checked);
      reg.appendChild(coolerAssignments);
      if(isAdmin()||S.isSuperAdmin)window.SWERegistrationComments103?.mount(reg,t);

      const organizationSection=document.createElement('section');organizationSection.className='tournament-action-section';organizationSection.dataset.tournamentSection='match';organizationSection.innerHTML='<div class="tournament-action-heading"><span class="tournament-step-number">2</span><div><h3>⚽ Organisation du match</h3><p>Terrain, consignes et liens utiles</p></div></div>';
      const editDetails=document.createElement('div');
      editDetails.style.marginTop='10px';
      const editBtn=document.createElement('button');
      editBtn.type='button';
      editBtn.textContent='✏️ Modifier date / terrain / heure / prix';

      const editBox=document.createElement('div');
      editBox.className='player'+(S.editingTournamentId===t.id?'':' hidden');
      editBox.style.marginTop='8px';
      editBox.onclick=e=>e.stopPropagation();
      editBox.onchange=e=>e.stopPropagation();

      const dateInput=document.createElement('input');
      dateInput.type='date';
      dateInput.value=t.tournament_date||'';

      const complexSel=document.createElement('select');
      complexSel.innerHTML='<option value="">Choisir le complexe</option>'+S.sportsComplexes.filter(c=>c.active!==false).map(c=>'<option value="'+c.id+'">'+esc(c.name)+(c.city?' • '+esc(c.city):'')+'</option>').join('');
      complexSel.value=t.complex_id||'';

      const pitchWrap=document.createElement('div');
      pitchWrap.style.marginTop='8px';

      const timeInput=document.createElement('input');
      timeInput.type='time';
      timeInput.value=t.start_time?String(t.start_time).slice(0,5):'09:00';

      const priceInput=document.createElement('input');
      priceInput.type='number';
      priceInput.min='0';
      priceInput.step='0.50';
      priceInput.placeholder='Prix / participant (€)';
      priceInput.value=(Number(t.entry_fee_cents||0)/100).toFixed(2);

      const refInput=document.createElement('input');
      refInput.placeholder='Nom ou n° de réservation (facultatif)';
      refInput.value=t.reservation_reference||'';

      let selectedPitchIds=new Set((t.reserved_pitch_ids||[]).map(String));
      // Une PWA peut temporairement avoir app.js en cache sans son module : ne jamais bloquer l’éditeur.
      const roleEditor=t.rotation_mode==='king_of_pitch'&&window.SWEPitchRoles?.editor
        ?window.SWEPitchRoles.editor(t,()=>[...selectedPitchIds])
        :null;

      const renderEditPitches=()=>{
        const rows=S.sportsPitches.filter(p=>p.active!==false&&String(p.complex_id)===String(complexSel.value));
        pitchWrap.innerHTML='<div class="muted" style="margin-bottom:6px"><b>Terrains réservés</b> • 1 à 3 terrains</div>'+
          (rows.length
            ? rows.map(p=>'<label class="player row" style="justify-content:flex-start"><input class="editTourPitchCheck" type="checkbox" value="'+p.id+'" style="width:auto" '+(selectedPitchIds.has(String(p.id))?'checked':'')+'><span>'+esc(p.name)+'</span></label>').join('')
            : '<div class="muted">Aucun terrain disponible pour ce complexe.</div>');

        pitchWrap.querySelectorAll('.editTourPitchCheck').forEach(cb=>{
          cb.onchange=e=>{
            e.stopPropagation();
            const checked=[...pitchWrap.querySelectorAll('.editTourPitchCheck:checked')];
            if(checked.length>3){
              cb.checked=false;
              toast('Maximum 3 terrains pour un tournoi.');
            }
            selectedPitchIds=new Set([...pitchWrap.querySelectorAll('.editTourPitchCheck:checked')].map(x=>String(x.value)));
            roleEditor?.refresh();
          };
        });
      };

      complexSel.onchange=e=>{
        e.stopPropagation();
        selectedPitchIds=new Set();
        renderEditPitches();
        roleEditor?.refresh();
      };

      renderEditPitches();

      const seasonEditSel=document.createElement('select');
      seasonEditSel.innerHTML='<option value="">Hors saison — statistiques du tournoi uniquement</option>'+S.seasons.map(s=>'<option value="'+s.id+'">'+esc(s.name)+(s.is_active?' • active':'')+'</option>').join('');
      seasonEditSel.value=t.season_id||'';

      const saveDetails=document.createElement('button');
      saveDetails.type='button';
      saveDetails.className='primary';
      saveDetails.textContent='💾 Enregistrer les modifications';

      const cancelDetails=document.createElement('button');
      cancelDetails.type='button';
      cancelDetails.textContent='Annuler';

      editBox.innerHTML='<div class="muted" style="margin-bottom:8px"><b>Modifier ce tournoi</b><br>La fenêtre reste ouverte tant que tu n’enregistres pas ou que tu n’annules pas.</div>';

      const firstGrid=document.createElement('div');
      firstGrid.className='grid g2';
      firstGrid.append(dateInput,complexSel);
      editBox.appendChild(firstGrid);
      editBox.appendChild(pitchWrap);
      if(roleEditor)editBox.appendChild(roleEditor.node);

      const detailsGrid=document.createElement('div');
      detailsGrid.className='grid g3';
      detailsGrid.style.marginTop='8px';
      detailsGrid.append(timeInput,priceInput,refInput);
      editBox.appendChild(detailsGrid);

      const seasonEditWrap=document.createElement('label');
      seasonEditWrap.className='player';
      seasonEditWrap.style.marginTop='8px';
      seasonEditWrap.innerHTML='<span class="muted"><b>📅 Saison</b> — facultatif</span><div class="muted" style="margin:4px 0 7px">Si une saison est choisie, les buts et passes de ce tournoi seront cumulés dans son classement. « Hors saison » conserve uniquement les statistiques propres à ce tournoi.</div>';
      seasonEditWrap.appendChild(seasonEditSel);
      editBox.appendChild(seasonEditWrap);

      const editActions=document.createElement('div');
      editActions.className='row';
      editActions.style.marginTop='10px';
      editActions.append(saveDetails,cancelDetails);
      editBox.appendChild(editActions);
      const saveStatus=document.createElement('p');saveStatus.setAttribute('role','status');editBox.appendChild(saveStatus);

      editBtn.onclick=e=>{
        e.preventDefault();
        e.stopPropagation();
        const opening=editBox.classList.contains('hidden');
        if(opening){
          S.editingTournamentId=t.id;
          editBox.classList.remove('hidden');
        }else{
          S.editingTournamentId=null;
          editBox.classList.add('hidden');
        }
      };

      cancelDetails.onclick=e=>{
        e.preventDefault();
        e.stopPropagation();
        S.editingTournamentId=null;
        editBox.classList.add('hidden');
        // Reprendre la synchronisation après fermeture volontaire.
        setTimeout(()=>safeAppSync(true),250);
      };

      saveDetails.onclick=async e=>{
        e.preventDefault();
        e.stopPropagation();

        const tournamentDate=dateInput.value;
        const complexId=complexSel.value;
        const pitchIds=[...pitchWrap.querySelectorAll('.editTourPitchCheck:checked')].map(x=>x.value);
        const startTime=timeInput.value;
        const price=Number(priceInput.value);

        if(!tournamentDate)return toast('Choisis la date du tournoi.');
        if(!complexId)return toast('Choisis le complexe sportif.');
        if(!pitchIds.length)return toast('Choisis au moins 1 terrain réservé.');
        if(pitchIds.length>3)return toast('Maximum 3 terrains pour un tournoi.');
        if(!startTime)return toast('Indique l’heure de réservation.');
        if(!Number.isFinite(price)||price<0)return toast('Indique un prix valide.');

        const complex=S.sportsComplexes.find(c=>String(c.id)===String(complexId));
        const selectedPitches=S.sportsPitches.filter(p=>pitchIds.includes(String(p.id))&&String(p.complex_id)===String(complexId));
        if(selectedPitches.length!==pitchIds.length)return toast('Un terrain sélectionné est invalide.');

        let rolePatch={};
        try{rolePatch=roleEditor?.patch()||{}}catch(error){return toast(error.message)}
        const venue=complex?.name||null;

        saveDetails.disabled=true;
        saveDetails.textContent='Enregistrement…';

        const tournamentPatch={
          ...rolePatch,
          tournament_date:tournamentDate,
          complex_id:complexId,
          reserved_pitch_ids:pitchIds,
          venue,
          start_time:startTime,
          entry_fee_cents:Math.round(price*100),
          reservation_reference:refInput.value.trim()||null,
          season_id:seasonEditSel.value||null
        };
        try{
          const result=roleEditor && window.SWEPitchRoles?.update
            ?await window.SWEPitchRoles.update(t,tournamentPatch)
            :await sb.from('tournaments').update(tournamentPatch).eq('id',t.id).select('id').single();
          if(result.error)throw result.error;
        }catch(error){
          saveDetails.disabled=false;
          saveDetails.textContent='💾 Enregistrer les modifications';
          saveStatus.textContent='Enregistrement impossible : '+(error.message||'réessaie après avoir vérifié ta connexion.');
          return;
        }

        S.editingTournamentId=null;
        await loadAll();
        setView('tournaments');
        toast('Tournoi modifié ✅ Date, terrain(s), heure, prix et saison mis à jour.');
      };

      editDetails.append(editBtn,editBox);
      organizationSection.appendChild(editDetails);
      window.SWERegistrationPresentation?.briefingEditor(organizationSection,t,{ratingGroupName:S.workspace.rating_group_name,saveRatingGroupName:async name=>{const {error}=await sb.from('workspaces').update({rating_group_name:name||null}).eq('id',S.workspace.id).select('id').single();if(error)throw error;S.workspace.rating_group_name=name;},editing:active=>{S.editingTournamentId=active?t.id:null;},save:async briefing=>{const {error}=await sb.from('tournaments').update({registration_briefing:briefing}).eq('id',t.id);if(error)throw error;}});

      const publicUrl=registrationLink(t);
      const shareBox=document.createElement('div');shareBox.style.marginTop='10px';
      shareBox.innerHTML='<div class="muted" style="margin-bottom:6px"><b>🔗 Lien unique de ce tournoi</b></div>';
      const linkRow=document.createElement('div');linkRow.className='row';
      const linkInput=document.createElement('input');linkInput.readOnly=true;linkInput.value=publicUrl;linkInput.style.flex='1';linkInput.title='Lien unique du tournoi '+(t.name||t.tournament_date);
      const copyBtn=document.createElement('button');copyBtn.textContent='Copier le lien';
      const waBtn=document.createElement('button');waBtn.textContent='📲 WhatsApp';waBtn.className='primary';
      copyBtn.onclick=async()=>{
        if(!publicUrl)return toast('Lien public indisponible.');
        try{await navigator.clipboard.writeText(publicUrl);toast('Lien unique du tournoi copié ✅')}
        catch(e){linkInput.focus();linkInput.select();toast('Lien sélectionné : copie-le.')}
      };
      waBtn.onclick=()=>{
        if(!publicUrl)return toast('Lien public indisponible.');
        const title=t.name||((t.format==='fast_conquest'?'Fast Conquête du ':'Tournoi du ')+(t.format==='fast_conquest'?String(t.tournament_date||'').split('-').reverse().join('.'):t.tournament_date));
        const msg='⚽ '+title+'\n📅 '+t.tournament_date+'\n\nLes inscriptions sont ouvertes. Clique sur le lien, choisis ton nom puis indique si tu participes :\n'+publicUrl;
        window.open('https://wa.me/?text='+encodeURIComponent(msg),'_blank','noopener');
      };
      linkRow.append(linkInput,copyBtn,waBtn);shareBox.appendChild(linkRow);organizationSection.appendChild(shareBox);

      const deskBox=document.createElement('div');deskBox.className='payment-link-card';deskBox.style.marginTop='10px';
      const deskUrl=t.payment_short_code?APP_URL+'?pay='+encodeURIComponent(String(t.payment_short_code).toUpperCase()):'';
      deskBox.innerHTML='<div class="payment-link-head"><span>✅</span><div><b>Lien de suivi des paiements sur place</b><small>Permet uniquement de marquer manuellement les joueurs PAYÉ / NON PAYÉ. Aucun encaissement en ligne depuis ce lien.</small></div><em>PRIVÉ</em></div>';
      const deskRow=document.createElement('div');deskRow.className='payment-link-row';
      const deskInput=document.createElement('input');deskInput.readOnly=true;deskInput.value=deskUrl||'Lien en cours de création';deskInput.className='short-link-input';
      const deskCopy=document.createElement('button');deskCopy.textContent='📋 Copier';deskCopy.disabled=!deskUrl;
      deskCopy.onclick=async()=>{try{await navigator.clipboard.writeText(deskInput.value);toast('Lien d’encaissement copié ✅')}catch(e){deskInput.focus();deskInput.select();toast('Lien sélectionné : copie-le.')}};
      const deskCode=document.createElement('span');deskCode.className='short-code-badge';deskCode.textContent=t.payment_short_code?'Code : '+String(t.payment_short_code).toUpperCase():'Code indisponible';
      deskRow.append(deskInput,deskCopy,deskCode);
      if(isAdmin()){
        const rotate=document.createElement('button');rotate.textContent='🔐 Régénérer';rotate.className='secondary';
        rotate.title='Invalide immédiatement l’ancien lien d’encaissement';
        rotate.onclick=async()=>{
          if(!confirm('Régénérer le lien de suivi des paiements ? L’ancien lien cessera immédiatement de fonctionner.'))return;
          rotate.disabled=true;
          const {data,error}=await sb.rpc('rotate_tournament_payment_access',{p_tournament_id:t.id});
          rotate.disabled=false;if(error)return toast(error.message);
          t.payment_short_code=data?.short_code||t.payment_short_code;
          deskInput.value=APP_URL+'?pay='+encodeURIComponent(String(t.payment_short_code).toUpperCase());
          deskCode.textContent='Code : '+String(t.payment_short_code).toUpperCase();
          toast('Nouveau lien de suivi des paiements généré ✅');
        };
        deskRow.appendChild(rotate);
      }
      deskBox.appendChild(deskRow);organizationSection.appendChild(deskBox);
      reg.insertBefore(organizationSection,coolerAssignments);
      d.appendChild(reg);
    }

    const finish=document.createElement('button');finish.textContent='Terminer le tournoi';finish.style.marginTop='8px';
    finish.onclick=async()=>{
      const conquestFallback=(t.format==='conquest'||t.rotation_mode==='conquest')&&!(S.matches||[]).some(m=>String(m.tournament_id)===String(t.id)&&m.competition_type==='conquest_playoff'&&m.status==='finished');
      if(conquestFallback){
        if(!confirm('La phase Conquête n’a pas été jouée.\n\nLe tournoi sera clôturé avec le premier du championnat qualificatif comme vainqueur.\n\nContinuer ?'))return;
      }else if(!confirm(t.format==='swe_crown'?'Déclarer ce tournoi terminé ? Les résultats restent dans l’historique. Un prochain tour entièrement vierge sera retiré ; termine les matchs déjà commencés avant de clôturer.':'Déclarer ce tournoi terminé ? Il restera disponible dans l’historique.'))return;
      finish.disabled=true;
      const {error}=await sb.rpc(conquestFallback?'finish_conquest_by_qualification_v2':'finish_tournament_with_payment_report',{p_tournament_id:t.id});
      if(error){finish.disabled=false;return toast(error.message)}
      if(S.activeTour===t.id)S.activeTour=null;
      await loadAll();
      toast('Tournoi terminé ✅');
    };
    const postTournament=document.createElement('details');postTournament.className='tournament-post-actions';
    postTournament.innerHTML='<summary><span>Actions après le tournoi</span><small>Terminer, consulter ou supprimer</small></summary>';
    if(hasAdminOps())postTournament.open=true;
    const postTournamentButtons=document.createElement('div');postTournamentButtons.className='tournament-post-buttons';
    if(hasAdminOps()){
      const qualifications=(S.matches||[]).filter(m=>m.tournament_id===t.id&&m.competition_type==='championship_qualification');
      const incomplete=t.format==='conquest'&&qualifications.some(m=>m.status==='finished')&&qualifications.some(m=>m.status!=='finished');
      if(tournamentInterrupted(t)||incomplete){
        const note=document.createElement('p');
        note.className='muted';
        note.textContent=tournamentInterrupted(t)?'Tournoi interrompu · Aucun vainqueur. Seuls les matchs terminés comptent.':'Championnat incomplet. En cas d’arrêt définitif, tu peux conserver les résultats sans attribuer de titre.';
        postTournamentButtons.append(note,interruptedFinishButton(t));
      }else{
        postTournamentButtons.appendChild(finish);
        // When listing several tournaments, only the selected one has its matches loaded.
        if(t.format==='conquest'&&t.id!==S.activeTour&&t.rotation_state?.format_workflow?.phase==='qualification')
          postTournamentButtons.appendChild(interruptedFinishButton(t));
      }
      const del=document.createElement('button');del.textContent='Supprimer';del.className='danger';del.style.margin='8px 0 0 8px';
      del.onclick=async()=>await deleteTournament(t);
      postTournamentButtons.appendChild(del);
    }else if(isCoorg()){
      const del=makeDisabledActionButton('Supprimer','Seul l’administrateur ou un admin temporaire peut supprimer un tournoi');
      del.style.margin='8px 0 0 8px';postTournamentButtons.appendChild(del);
    }
    if(postTournamentButtons.childElementCount){postTournament.appendChild(postTournamentButtons);d.appendChild(postTournament);}
    if(!t.finished_at){
      window.__sweOpenRegistrationLists=window.__sweOpenRegistrationLists||new Set();
      const isRegOpen=window.__sweOpenRegistrationLists.has(t.id);
      const regBtn=document.createElement('button');
      regBtn.type='button';
      regBtn.textContent=isRegOpen?'Masquer la liste des inscrits':'👥 Afficher la liste des inscrits';
      regBtn.style.marginTop='10px';
      const regList=document.createElement('div');
      regList.className=isRegOpen?'':'hidden';
      regList.style.marginTop='10px';
      if(isRegOpen&&S.activeTour===t.id)regList.innerHTML=registrationSummaryHtml(t.id);
      else if(isRegOpen)regList.innerHTML='<p class="muted">Chargement des inscrits…</p>';

      regBtn.onclick=async()=>{
        const opening=!window.__sweOpenRegistrationLists.has(t.id);
        if(opening){
          window.__sweOpenRegistrationLists.add(t.id);
          if(S.activeTour!==t.id){
            S.activeTour=t.id;
            await loadTournament();
            renderAll();
            return;
          }
          regList.innerHTML=registrationSummaryHtml(t.id);

          regList.classList.remove('hidden');
          regBtn.textContent='Masquer la liste des inscrits';
        }else{
          window.__sweOpenRegistrationLists.delete(t.id);
          regList.classList.add('hidden');
          regBtn.textContent='👥 Afficher la liste des inscrits';
        }
      };
      d.append(regBtn,regList);
    }
    appendTournamentSeasonControl(d,t);
    box.appendChild(d);
  });

  if(finished.length){
    const archiveSection=document.createElement('section');
    archiveSection.className='tournament-archives-section';
    const h=document.createElement('div');h.className='tournament-archives-heading';
    h.innerHTML='<div><span>ARCHIVES</span><h2>Tournois terminés</h2><p>Résultats, équipes, MVP, buteurs et passeurs restent disponibles à tout moment.</p></div><b>'+finished.length+' tournoi'+(finished.length>1?'s':'')+'</b>';
    archiveSection.appendChild(h);
    const archiveList=document.createElement('div');archiveList.className='tournament-archives-list';
    archiveSection.appendChild(archiveList);
    box.appendChild(archiveSection);
    finished.forEach(t=>{
      const d=document.createElement('article');d.className='tournament-archive-card';
      const format=t.format==='swe_crown'?'👑 Roi du terrain':t.format==='fast_conquest'?'⚔️ Fast Conquête':t.format==='king_of_pitch'?'👑 Roi du terrain':t.format==='league'?'🏁 Championnat':t.format==='conquest'?'⚔️ Conquête':'⚽ Tournoi';
      d.innerHTML='<div class="tournament-archive-mark">🏆</div><div class="tournament-archive-main"><div class="tournament-archive-top"><div><span class="tournament-archive-kicker">TERMINÉ</span><h3>'+esc(t.name||((t.format==='fast_conquest'?'Fast Conquête du ':'Tournoi du ')+(t.format==='fast_conquest'?String(t.tournament_date||'').split('-').reverse().join('.'):t.tournament_date)))+'</h3></div><span class="tournament-archive-date">📅 '+esc(t.tournament_date||'Date non renseignée')+'</span></div><div class="tournament-archive-meta"><span>'+esc(format)+'</span><span>🏆 Saison : '+esc(seasonNameForTournament(t))+'</span></div></div>';
      const actions=document.createElement('div');actions.className='tournament-archive-actions';
      const view=document.createElement('button');view.textContent='Voir les résultats';view.className='primary';
      view.onclick=async()=>await showTournamentHistory(t);
      actions.appendChild(view);
      if(isAdmin()){
        const payReport=document.createElement('button');payReport.textContent='🧾 Paiements';
        payReport.onclick=async()=>{
          payReport.disabled=true;
          const {data,error}=await sb.rpc('admin_get_tournament_payment_report',{p_tournament_id:t.id});
          payReport.disabled=false;
          if(error)return toast(error.message);
          if(!data)return toast('Aucun rapport de paiement archivé pour ce tournoi.');
          paymentReportPrint(data,'Administrateur');
        };
        actions.appendChild(payReport);
      }
      if(hasAdminOps()){
        const del=document.createElement('button');del.textContent='Supprimer';del.className='danger';
        del.onclick=async()=>await deleteTournament(t);
        actions.appendChild(del);
      }else if(isCoorg()){
        actions.appendChild(makeDisabledActionButton('Supprimer','Seul l’administrateur ou un admin temporaire peut supprimer un tournoi'));
      }
      d.appendChild(actions);
      archiveList.appendChild(d);
    });
  }

  if(!tournamentOnly.length)box.innerHTML='<p class="muted">Aucun tournoi pour le moment.</p>';
  updateTournamentCountdowns();
}

function archiveTeamGrid(teams,roster,players,standings,hasWinner){
  const order=new Map(standings.map((x,i)=>[String(x.id),i]));
  const names=new Map(players.map(x=>[String(x.id),x.name]));
  const sorted=(teams||[]).slice().sort((a,b)=>(order.get(String(a.id))??999)-(order.get(String(b.id))??999));
  if(!sorted.length)return '<p class="muted">Aucune équipe enregistrée.</p>';
  return '<div class="archive-team-grid">'+sorted.map(team=>{
    const rank=order.get(String(team.id)),won=rank===0&&hasWinner;
    const ids=[...new Set(roster.filter(row=>String(row.team_id)===String(team.id)).map(row=>String(row.player_id)))];
    return '<article class="archive-team-card'+(won?' archive-team-winner':'')+'"><header>'+historyRankingTeamLabel(team)+(rank!==undefined?'<span class="archive-team-rank">'+(won?'🏆 Vainqueur':'#'+(rank+1))+'</span>':'')+'</header>'+(ids.length?'<ol>'+ids.map(id=>'<li>'+esc(names.get(id)||'Joueur')+'</li>').join('')+'</ol>':'<p class="muted">Composition non enregistrée.</p>')+'</article>';
  }).join('')+'</div>';
}
async function showTournamentHistory(t){
  const {data:teams,error:te}=await sb.from('teams').select('*').eq('tournament_id',t.id).order('created_at');
  if(te)return toast(te.message);
  const {data:matches,error:me}=await sb.from('matches').select('*').eq('tournament_id',t.id).order('match_order');
  if(me)return toast(me.message);
  const mids=(matches||[]).map(m=>m.id);
  let goals=[];
  if(mids.length){
    const {data,error}=await sb.from('goals').select('*').in('match_id',mids);
    if(error)return toast(error.message);
    goals=data||[];
  }
  const [rosterResult,assignmentResult]=await Promise.all([
    teams?.length?sb.from('team_players').select('*').in('team_id',teams.map(x=>x.id)):Promise.resolve({data:[]}),
    mids.length?sb.from('match_player_assignments').select('*').in('match_id',mids):Promise.resolve({data:[]})
  ]);
  const archiveTeamPlayers=rosterResult.data||[];
  const archiveAssignments=assignmentResult.data||[];
  const teamMap=new Map((teams||[]).map(x=>[x.id,x.name]));
  // Ne jamais attribuer un point pour un match programmé (ex. 0–0 après archivage).
  const finishedMatches=(matches||[]).filter(m=>m.status==='finished');
  const kingScoring=globalThis.SWEKingScoring.create(t,matches);
  const kingFormat=kingScoring.king;
  const stats=(teams||[]).map(x=>({id:x.id,name:x.name,color:x.color,mj:0,v:0,n:0,d:0,bp:0,bc:0,roi:0,pts:0}));
  const sm=new Map(stats.map(x=>[x.id,x]));
  finishedMatches.forEach(m=>{
    const h=sm.get(m.home_team_id),a=sm.get(m.away_team_id);if(!h||!a)return;
    const hs=Number(m.home_score||0),as=Number(m.away_score||0);
    const royal=kingScoring.onKing(m);
    const victoryPoints=kingScoring.victoryPoints(m);
    h.mj++;a.mj++;h.bp+=hs;h.bc+=as;a.bp+=as;a.bc+=hs;
    const winner=kingScoring.winner(m);
    if(winner===m.home_team_id){h.v++;a.d++;h.pts+=victoryPoints;if(royal)h.roi++}
    else if(winner===m.away_team_id){a.v++;h.d++;a.pts+=victoryPoints;if(royal)a.roi++}
    else{h.n++;a.n++;h.pts++;a.pts++}
  });
  stats.sort((a,b)=>b.pts-a.pts||(b.bp-b.bc)-(a.bp-a.bc)||b.bp-a.bp||a.name.localeCompare(b.name,'fr'));

  const ps=new Map(S.players.map(x=>[x.id,{id:x.id,name:x.name,is_group_member:x.is_group_member,g:0,a:0}]));
  goals.forEach(g=>{
    if(!g.is_own_goal&&ps.has(g.scorer_player_id))ps.get(g.scorer_player_id).g++;
    if(g.assister_player_id&&ps.has(g.assister_player_id))ps.get(g.assister_player_id).a++;
  });
  let scor=[...ps.values()].filter(x=>x.g).sort((a,b)=>b.g-a.g||a.name.localeCompare(b.name));
  let ass=[...ps.values()].filter(x=>x.a).sort((a,b)=>b.a-a.a||a.name.localeCompare(b.name));
  scor=competitionRanks(scor,'g');ass=competitionRanks(ass,'a');

  const panel=$('#tournamentHistoryPage');
  if(!panel)return toast('La page des résultats est indisponible.');

  const teamRows=stats.map((x,i)=>'<div class="rank history-ranking-row"><b>'+(i+1)+'</b><span class="history-ranking-team-cell">'+historyRankingTeamLabel(x)+'<span class="muted history-ranking-team-meta">('+x.mj+' MJ • '+(x.bp-x.bc>=0?'+':'')+(x.bp-x.bc)+' • BP '+x.bp+' / BC '+x.bc+(kingFormat?' • 👑 '+x.roi:'')+')</span></span><b class="right">'+x.pts+' pts</b></div>').join('');
  const scorerRows=scor.map(x=>'<div class="rank '+(x.is_group_member===false?'guest-row':'')+'"><b>'+x.rank+'</b><span>'+esc(x.name)+(x.is_group_member===false?' <span class="guest-badge">'+esc(guestLabel(p(x.id)))+'</span>':'')+'</span><b class="right">'+x.g+' but'+(x.g>1?'s':'')+'</b></div>').join('');
  const assistRows=ass.map(x=>'<div class="rank '+(x.is_group_member===false?'guest-row':'')+'"><b>'+x.rank+'</b><span>'+esc(x.name)+(x.is_group_member===false?' <span class="guest-badge">'+esc(guestLabel(p(x.id)))+'</span>':'')+'</span><b class="right">'+x.a+' passe'+(x.a>1?'s':'')+'</b></div>').join('');
  const matchRows=finishedMatches.map((m,i)=>{
    const mg=goals.filter(g=>g.match_id===m.id);
    const goalLines=mg.map(g=>{
      const scorer=p(g.scorer_player_id);
      const assister=g.assister_player_id?p(g.assister_player_id):null;
      const team=teamMap.get(g.team_id);
      return '<div class="small" style="margin-top:5px">⚽ '+(g.is_own_goal?'<span class="swe-csc-badge">CSC</span> ':'')+esc(scorer?.name||'?')+
        (g.is_own_goal?' <span class="muted">• but contre son camp</span>':(assister?' <span class="muted">← passe '+esc(assister.name)+'</span>':''))+
        (team?' <span class="muted">• '+esc(team)+'</span>':'')+
        '</div>';
    }).join('');
    return '<div class="player" style="padding:10px 0">'+
      '<div class="archive-match-label">Match '+(m.match_order||i+1)+(m.pitch?' · '+esc(m.pitch):'')+'</div>'+
      '<div class="history-scoreline">'+historyTeamName116(m,'home',teamMap.get(m.home_team_id))+'<div class="score">'+m.home_score+' - '+m.away_score+'</div>'+historyTeamName116(m,'away',teamMap.get(m.away_team_id))+'</div>'+
      (goalLines||'<div class="small muted" style="margin-top:5px">Aucun buteur enregistré</div>')+
      '</div>';
  }).join('');

  const champion=stats[0]?.name||'Résultats disponibles';
  const ratingsEnabled=S.workspaceFeatures?.player_ratings_enabled!==false;
  const historyMvp=ratingsEnabled&&window.SWETournamentMVP
    ?(assignmentResult.error?'<section class="history-card"><h2>🏅 Distinctions individuelles</h2><p class="muted">Les notes ne sont pas disponibles pour le moment.</p></section>':window.SWETournamentMVP.render({tournament:t,matches:matches||[],goals,assignments:archiveAssignments,players:S.players,teams}))
    :'';
  const rosterHtml=rosterResult.error?'<p class="muted">Compositions indisponibles pour le moment.</p>':archiveTeamGrid(teams,archiveTeamPlayers,S.players,stats,!tournamentInterrupted(t)&&finishedMatches.length>0);

  panel.innerHTML=
    '<div style="margin-bottom:14px"><button id="backToTournamentArchives" type="button">← Retour aux archives</button></div>'+
    '<section class="history-live-hero">'+
      '<div><span class="history-live-kicker">SWÉ ARCHIVES · RÉSULTATS OFFICIELS</span><h1>⚽ '+esc(t.name||((t.format==='fast_conquest'?'Fast Conquête du ':'Tournoi du ')+(t.format==='fast_conquest'?String(t.tournament_date||'').split('-').reverse().join('.'):t.tournament_date)))+'</h1><p>Résultats, classement final, buteurs et passeurs du tournoi.</p></div>'+
      '<div class="history-live-date">📅 '+esc(t.tournament_date||'Date non renseignée')+'<div style="margin-top:8px">🏆 Saison : '+esc(seasonNameForTournament(t))+'</div></div>'+
    '</section>'+
    '<section class="history-summary-grid">'+
      ((tournamentInterrupted(t)||!finishedMatches.length)?'<article><span>Tournoi sans résultat complet</span><b>Aucun vainqueur</b></article>':'<article><span>🏆 VAINQUEUR</span><b>'+esc(champion)+'</b></article>')+
      '<article><span>⚽ MATCHS JOUÉS</span><b>'+finishedMatches.length+'</b></article>'+
      '<article><span>🔥 BUTS MARQUÉS</span><b>'+finishedMatches.reduce((n,m)=>n+Number(m.home_score||0)+Number(m.away_score||0),0)+'</b></article>'+
    '</section>'+
    historyMvp+
    '<section class="history-results-grid">'+
      '<article class="history-card history-ranking"><h2>'+(tournamentInterrupted(t)?'Classement partiel':'🏆 Classement final')+'</h2>'+(teamRows||'<p class="muted">Aucun classement.</p>')+(kingFormat?'<p class="muted small">👑 '+kingScoring.legend+' Seuls les matchs terminés comptent.</p>':'')+'</article>'+
      '<article class="history-card"><h2>⚽ Buteurs du tournoi</h2>'+(scorerRows||'<p class="muted">Aucun buteur.</p>')+'</article>'+
      '<article class="history-card"><h2>🎯 Passeurs du tournoi</h2>'+(assistRows||'<p class="muted">Aucun passeur.</p>')+'</article>'+
    '</section>'+
    '<section class="history-card archive-roster-section"><h2>👥 Composition des équipes</h2>'+rosterHtml+'</section>'+
    '<section class="history-card history-match-card"><div class="history-card-heading"><div><span>FEUILLE DE MATCH</span><h2>📋 Tous les résultats</h2></div><button id="closeHistoryPanel">← Retour aux archives</button></div>'+(matchRows||'<p class="muted">Aucun match enregistré.</p>')+'</section>';
  const returnToArchives=()=>{const view=$('#view-tournaments');if(view)view.dataset.tournamentPane='archives';setView('tournaments');};
  $('#backToTournamentArchives').onclick=returnToArchives;
  $('#closeHistoryPanel').onclick=returnToArchives;
  setView('tournament-history');
}

$('#newSeasonBtn').onclick=()=>$('#newSeasonBox').classList.toggle('hidden');
$('#createSeason').onclick=async()=>{const name=$('#seasonName').value.trim();if(!name)return;const {error}=await sb.from('seasons').insert({workspace_id:S.workspace.id,name,starts_on:today(),is_active:true});if(error)return toast(error.message);$('#seasonName').value='';$('#newSeasonBox').classList.add('hidden');toast('Saison créée')};
const newTournamentToggle=$('#newTournamentToggle');
if(newTournamentToggle)newTournamentToggle.onclick=()=>{
  S.tournamentCreateOpen=true;
  S.seasonAdminOpen=false;
  applyPermissions();
  refreshTournamentThirdHalfSetup();
  $('#tournamentAdminCard')?.scrollIntoView({behavior:(matchMedia('(pointer:coarse)').matches?'auto':'smooth'),block:'start'});
};
$('#tourThirdHalfActive')?.addEventListener('change',refreshTournamentThirdHalfSetup);
const cancelTournamentCreate=$('#cancelTournamentCreate');
if(cancelTournamentCreate)cancelTournamentCreate.onclick=()=>{
  S.tournamentCreateOpen=false;
  applyPermissions();
  $('#tournamentList')?.scrollIntoView({behavior:(matchMedia('(pointer:coarse)').matches?'auto':'smooth'),block:'start'});
};
const seasonSettingsToggle=$('#seasonSettingsToggle');
if(seasonSettingsToggle)seasonSettingsToggle.onclick=()=>{
  S.seasonAdminOpen=!S.seasonAdminOpen;
  S.tournamentCreateOpen=false;
  applyPermissions();
  if(S.seasonAdminOpen)$('#seasonAdminCard')?.scrollIntoView({behavior:(matchMedia('(pointer:coarse)').matches?'auto':'smooth'),block:'start'});
};

$('#createTournament').onclick=async()=>{
  if(isCoorg()&&!hasTemporaryAdmin()&&!S.myPermissions.can_create_tournaments)return toast('Tu n’es pas autorisé à créer un tournoi.');
  const btn=$('#createTournament');
  const date=$('#tourDate').value;
  if(!date)return toast('Choisis une date.');
  const deadlineLocal=$('#tourRegistrationDeadline')?.value||'';
  const registrationDeadline=registrationDeadlineIso(deadlineLocal);
  if(!registrationDeadline)return toast('Indique la date et l’heure de fin des inscriptions.');
  const eventStart=new Date(date+'T'+($('#tourStartTime')?.value||'09:00')+':00-04:00').getTime();
  const deadlineMs=new Date(registrationDeadline).getTime();
  if(deadlineMs<=Date.now())return toast('La fin des inscriptions doit être dans le futur.');
  if(deadlineMs>=eventStart)return toast('La fin des inscriptions doit être avant le début du tournoi.');
  const complexId=$('#tourComplex')?.value||'';
  const startTime=$('#tourStartTime')?.value||'';
  const feeRaw=$('#tourEntryFee')?.value;
  const pitchIds=[...document.querySelectorAll('.tourPitchCheck:checked')].map(x=>x.value);
  if(!complexId)return toast('Choisis le complexe sportif.');
  if(!pitchIds.length)return toast('Choisis au moins 1 terrain réservé.');
  if(pitchIds.length>3)return toast('Maximum 3 terrains pour un tournoi.');
  if(!startTime)return toast('Indique l’heure de réservation.');
  if(feeRaw===''||Number(feeRaw)<0)return toast('Indique le prix par participant.');
  const complex=S.sportsComplexes.find(c=>c.id===complexId);
  const selectedPitches=S.sportsPitches.filter(p=>pitchIds.includes(p.id));
  if(selectedPitches.length!==pitchIds.length)return toast('Un terrain sélectionné est invalide.');
  btn.disabled=true;btn.textContent='Création…';
  try{
    const venue=complex?.name||null;
    const row={
      workspace_id:S.workspace.id,
      season_id:$('#seasonSelect').value||null,
      name:$('#tourName').value.trim()||null,
      tournament_date:date,
      format:$('#tourFormat').value,
      fast_team_mode:$('#tourFormat').value==='fast_conquest'?$('#tourTeamCompositionMode input:checked')?.value:null,
      status:'draft',
      max_players:Math.max(10,Math.min(workspaceTournamentPlayerCap(),Number($('#tourMaxPlayers').value)||workspaceTournamentPlayerCap())),
      registration_open:$('#tourRegistrationOpen').checked,
      registration_profile_comments_enabled:$('#tourProfileComments103')?.checked!==false,
      registration_event_comments_enabled:$('#tourEventComments103')?.checked!==false,
      registration_deadline:registrationDeadline,
      complex_id:complexId,
      reserved_pitch_ids:pitchIds,
      venue,
      start_time:startTime,
      entry_fee_cents:Math.round(Number(feeRaw)*100),
      reservation_reference:$('#tourReservationRef')?.value.trim()||null,
      discovery_mode:$('#tourDiscoveryMode')?.value||'unlisted',
      ...$('#tourAdminPaymentLink').sweEditor?.save(),
      ...($('#tourAdminPaymentLink').value.trim()&&$('#tourAdminPaymentProvider').value==='Revolut'?{revolut_saved_at:new Date().toISOString()}:{}),
      admin_payment_provider:$('#tourAdminPaymentProvider')?.value||null,
      admin_payment_link:$('#tourAdminPaymentLink')?.value.trim()||null,
      admin_payment_link_enabled:!!$('#tourAdminPaymentLinkEnabled')?.checked,
      allow_external_players:!!$('#tourAllowExternal')?.checked,
      external_payment_required:!!$('#tourExternalPaymentRequired')?.checked && !!S.organizerSettings?.external_payment_ready,online_payment_enabled:!!$('#tourOnlinePaymentEnabled')?.checked && !!S.organizerSettings?.external_payment_ready,third_half_active:!!S.workspaceFeatures.third_half_enabled&&!!$('#tourThirdHalfActive')?.checked,
      // Le choix est fait à la création : l'admin compose seul ou ouvre un avis collégial.
      team_review_requested:$('#tourFormat').value!=='fast_conquest'&&!!S.workspaceFeatures.team_review_enabled&&$('#tourTeamCompositionMode input:checked')?.value==='collaborative',
      // Cinq propositions au total : le premier tirage + quatre nouveaux tirages.
      max_team_redraws:4,
      team_review_duration_minutes:60
    };
    row.cooler_required=row.third_half_active&&$('#cooler75').value==='required';
    if(row.cooler_required&&(!row.admin_payment_link_enabled||row.admin_payment_provider!=='Revolut'||!row.admin_payment_link||!row.entry_fee_cents||!row.revolut_extras?.length))throw Error('Glacière obligatoire — active ton lien Revolut, indique le prix du SWÉ et au moins une contribution.');
    if(row.format==='swe_crown'){
      const pitchNames=selectedPitches.map(p=>String(p.name||'').trim().toLowerCase());
      if(pitchNames.length!==3||!['carrefour','mercedes','boulogne'].every(n=>pitchNames.includes(n)))throw new Error('Le Roi du terrain nécessite Carrefour, Mercedes et Boulogne.');
      if(!Number.isInteger(row.max_players)||row.max_players<30||row.max_players>36)throw new Error('Le Roi du terrain se joue à six équipes de cinq : choisis 30 à 36 places.');
      row.rotation_mode='swe_crown';row.rotation_state={version:2,initialized:false,team_count:6,matches_per_round:3};
    }
    if(row.format==='fast_conquest'&&(!row.fast_team_mode||pitchIds.length!==3))throw new Error('Choisis le mode de composition et exactement trois terrains pour Fast Conquête.');
    if(row.discovery_mode!=='unlisted'&&!row.allow_external_players)throw new Error('Active « Accepter des joueurs externes » pour rendre ce Swé visible aux joueurs solo.');
    if(row.admin_payment_link_enabled&&(!row.admin_payment_provider||!row.admin_payment_link))throw new Error('Choisis la solution de paiement et ajoute ton lien HTTPS avant de l’afficher.');
    if(row.external_payment_required&&row.entry_fee_cents<=0)throw new Error('Indique un prix par participant avant d’exiger un paiement en ligne.');
    if(S.workspaceFeatures.third_half_enabled)row.cooler_suggested_cents=Math.min(500,Math.round(Math.max(0,Number($('#tourCoolerSuggested')?.value)||0)*100));
    const {data,error}=await sb.from('tournaments').insert(row).select().single();
    if(error)throw error;
    if(row.third_half_active){
      const {error:assignmentError}=await sb.rpc('admin_save_third_half_assignments_v2',{
        p_tournament_id:data.id,
        p_payment_player_id:null,
        p_cooler_player_id:$('#tourCoolerPlayer')?.value||null,
        p_ice_player_id:$('#tourIcePlayer')?.value||null
      });
      if(assignmentError)console.warn('SWÉ: affectations glacière non enregistrées',assignmentError);
    }
    S.activeTour=data.id;
    S.tournaments=[data,...S.tournaments.filter(t=>t.id!==data.id)].sort((a,b)=>String(b.tournament_date).localeCompare(String(a.tournament_date)));
    S.tPlayers=[];S.teams=[];S.teamPlayers=[];S.matches=[];S.goals=[];
    $('#tourName').value='';$('#tourReservationRef').value='';$('#cooler75').value='optional';$('#cooler75').onchange?.();
    S.tournamentCreateOpen=false;
    renderAll();
    setView('tournaments');
    await loadAll();
    setView('tournaments');
    applyPermissions();
    toast('Nouveau tournoi créé ✅ Compte à rebours des inscriptions activé.');
  }catch(error){
    toast(error.message||'Impossible de créer le tournoi');
  }finally{
    btn.disabled=false;btn.textContent='Créer le tournoi';
  }
};

function presentIds(){return new Set(S.tPlayers.filter(x=>x.present&&x.registration_status!=='waitlist').map(x=>x.player_id))} function teamPlayerIds(teamId){return S.teamPlayers.filter(x=>x.team_id===teamId).map(x=>x.player_id)}
function hasGeneratedTournamentTeams(){return S.teams.some(team=>!team.is_preformed)}
function teamReviewStatusLabel(status){
  return ({not_started:'Pas démarrée',pending:'Avis en cours',redraw_requested:'Nouveau tirage demandé',approved:'Composition validée',cancelled:'Création annulée'})[status]||status||'—';
}
function renderTeamReviewPanel(t){
  const box=$('#teamReviewPanel');if(!box)return;
  if(!t||t.format==='league'||!S.workspaceFeatures.team_review_enabled||!t.team_review_requested){box.classList.add('hidden');box.innerHTML='';return;}
  const r=S.teamReviewState||{status:t.team_review_status||'not_started',max_redraws:Number(t.max_team_redraws??4),redraws_used:Number(t.team_redraws_used||0),eligible_count:0,validate_votes:0,redraw_votes:0};
  const deadline=r.deadline?new Date(r.deadline):null;
  const deadlineText=deadline&&!Number.isNaN(deadline.getTime())?deadline.toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
  const remaining=Math.max(0,Number(r.redraws_remaining ?? (Number(r.max_redraws||0)-Number(r.redraws_used||0))));
  const statusClass=String(r.status||'not_started').replace(/_/g,'-');
  let html='<div class="team-review-head"><div><b>🗳️ Validation collaborative du tirage</b><div class="muted">Les co-gestionnaires inscrits à ce Swé disposent d’une heure pour donner leur avis. Les équipes restent masquées sur le lien public jusqu’à leur publication par l’administrateur.</div></div><span class="team-review-status '+statusClass+'">'+esc(teamReviewStatusLabel(r.status))+'</span></div>'+
    '<div class="team-review-stats"><span>👥 '+Number(r.eligible_count||0)+' co-gestionnaire(s) concerné(s)</span><span>✅ '+Number(r.validate_votes||0)+' valider</span><span>🔄 '+Number(r.redraw_votes||0)+' refaire</span><span>♻️ '+Number(r.redraws_used||0)+' / '+Number(r.max_redraws||0)+' nouveau(x) tirage(s)</span></div>';
  if(r.status==='pending')html+='<div class="team-review-deadline">⏳ Avis possibles jusqu’au <b>'+esc(deadlineText)+'</b>.</div>';
  if(isAdmin()){
    html+='<div class="team-review-admin"><label><span>Nombre maximum de nouveaux tirages</span><input id="teamReviewMaxRedraws" type="number" min="0" max="4" value="'+Math.min(4,Number(r.max_redraws ?? t.max_team_redraws ?? 4))+'"></label><button id="saveTeamReviewLimit">💾 Enregistrer la limite</button>'+
      (r.status==='pending'?'<button id="approveTeamsNow" class="primary">✅ Valider maintenant</button>':'')+
      (r.status==='redraw_requested'&&remaining>0?'<button id="applyTeamRedraw" class="primary">🔄 Refaire le tirage ('+remaining+' restant'+(remaining>1?'s':'')+')</button>':'')+
      ((S.teams||[]).length?'<button id="cancelTeamGeneration" class="danger">↩ Annuler la création des équipes</button>':'')+'</div>';
  }else if(isCoorg()){
    if(r.status==='pending'&&r.my_eligible){
      html+='<div class="team-review-vote"><b>Ton avis</b><div class="row"><button id="voteValidateTeams" class="'+(r.my_vote==='validate'?'primary':'')+'">✅ Valider</button><button id="voteRedrawTeams" class="'+(r.my_vote==='redraw'?'danger':'')+'">🔄 Refaire le tirage</button></div>'+(r.my_vote?'<div class="muted">Ton choix actuel : <b>'+(r.my_vote==='validate'?'Valider':'Refaire le tirage')+'</b>. Tu peux le modifier tant que l’heure n’est pas écoulée.</div>':'')+'</div>';
    }else if(r.status==='pending'&&!r.my_eligible){
      html+='<div class="readonly-note">Le vote est réservé aux co-gestionnaires qui sont eux-mêmes inscrits à ce Swé.</div>';
    }
  }
  if(r.status==='redraw_requested')html+='<div class="readonly-note"><b>🔄 La majorité demande un nouveau tirage.</b> L’administrateur peut appliquer le prochain tirage dans la limite autorisée.</div>';
  if(r.status==='approved')html+='<div class="readonly-note success-note"><b>✅ Composition validée.</b> '+(t.teams_published_at?'Les équipes sont publiées.':'Clique sur Publier les équipes lorsque les compositions sont définitives.')+'</div>';
  box.innerHTML=html;box.classList.remove('hidden');
  const save=$('#saveTeamReviewLimit');if(save)save.onclick=async()=>{const max=Math.max(0,Math.min(4,Number($('#teamReviewMaxRedraws').value)||0));save.disabled=true;const {error}=await sb.rpc('admin_configure_tournament_team_review',{p_tournament_id:t.id,p_max_redraws:max,p_requested:true,p_duration_minutes:60});save.disabled=false;if(error)return toast(error.message);await loadTournament();renderTeams();toast('Limite de nouveaux tirages enregistrée ✅');};
  const approve=$('#approveTeamsNow');if(approve)approve.onclick=async()=>{if(!confirm('Valider cette composition maintenant ? Elle restera privée jusqu’à sa publication.'))return;approve.disabled=true;const {error}=await sb.rpc('admin_approve_tournament_team_review',{p_tournament_id:t.id});approve.disabled=false;if(error)return toast(error.message);await loadTournament();renderTeams();toast('Composition validée ✅');};
  const redraw=$('#applyTeamRedraw');if(redraw)redraw.onclick=()=>runSmartTeamGeneration(true);
  const cancel=$('#cancelTeamGeneration');if(cancel)cancel.onclick=async()=>{if(!confirm('Annuler la création des équipes ?\n\nLes équipes générées, les matchs associés et la phase de validation seront supprimés. Les équipes préformées restent conservées.'))return;cancel.disabled=true;const {error}=await sb.rpc('admin_cancel_tournament_team_generation',{p_tournament_id:t.id});cancel.disabled=false;if(error)return toast(error.message);await loadAll();S.activeTour=t.id;await loadTournament();renderAll();toast('Création des équipes annulée.');};
  const vote=async decision=>{const {error}=await sb.rpc('vote_tournament_team_review',{p_tournament_id:t.id,p_decision:decision});if(error)return toast(error.message);await loadTournament();renderTeams();toast(decision==='validate'?'Avis enregistré : valider ✅':'Avis enregistré : refaire le tirage 🔄');};
  const vb=$('#voteValidateTeams');if(vb)vb.onclick=()=>vote('validate');
  const rb=$('#voteRedrawTeams');if(rb)rb.onclick=()=>vote('redraw');
}

const SWE_TEAM_COLOR_META={
  '#111827':'Noir','#2563eb':'Bleu','#f8fafc':'Blanc','#dc2626':'Rouge','#16a34a':'Vert',
  '#eab308':'Jaune','#f97316':'Orange','#7c3aed':'Violet','#ec4899':'Rose','#78350f':'Marron','#64748b':'Gris'
};
function sweTeamColor(team){
  const raw=String(team?.color||'').trim().toLowerCase();
  if(raw)return raw;
  const name=String(team?.name||'').trim().toLowerCase();
  const aliases={noir:'#111827',noirs:'#111827',bleu:'#2563eb',bleus:'#2563eb',blanc:'#f8fafc',blancs:'#f8fafc',rouge:'#dc2626',rouges:'#dc2626',vert:'#16a34a',verts:'#16a34a',jaune:'#eab308',jaunes:'#eab308',orange:'#f97316',oranges:'#f97316',violet:'#7c3aed',violets:'#7c3aed',rose:'#ec4899',roses:'#ec4899',marron:'#78350f',marrons:'#78350f',gris:'#64748b'};
  return aliases[name]||'#64748b';
}
function historyRankingTeamLabel(team){
  const color=sweTeamColor(team),safeColor=/^#[0-9a-f]{6}$/i.test(color)?color:'#64748b';
  return '<span class="history-ranking-team"><span class="history-ranking-color-dot" style="--team-color:'+esc(safeColor)+'" aria-hidden="true"></span><b>'+esc(team?.name||'?')+'</b></span>';
}
function sweTeamColorLabel(team){return SWE_TEAM_COLOR_META[sweTeamColor(team)]||'Couleur personnalisée';}
function sweTeamTextColor(hex){return ['#f8fafc','#eab308'].includes(String(hex).toLowerCase())?'#111827':'#ffffff';}
function tournamentCommonSubstitutes(){
  const assigned=new Set(S.teamPlayers.map(x=>String(x.player_id)));
  return S.tPlayers.filter(r=>r.present&&r.is_substitute&&r.registration_status!=='waitlist'&&!assigned.has(String(r.player_id)))
    .map(r=>p(r.player_id)).filter(Boolean);
}
async function syncTournamentSubstitutes(tournamentId){
  const result=await sb.rpc('sync_tournament_substitutes',{p_tournament_id:tournamentId});
  if(result.error)throw result.error;
  return result.data||null;
}
function chienBoulLabel(score){return '🐶⚽ Note équipe évaluée par Chien Boul Academy : '+(Number(score||0)*2).toFixed(1)+'/10';}

function guestTeamTournamentLabel(playerId,tournament){
  if(!tournament||!S.playerParticipations)return '';
  const played=S.playerParticipations[canonicalPlayerId(playerId)]||0;
  if(tournament.status==='finished'){
    return played?played+(played===1?' tournoi joué':' tournois joués'):'';
  }
  return played?(played+1)+'e tournoi':'1er tournoi';
}

function renderTeams(){
  // L'onglet Équipes suit toujours le tournoi actuellement ouvert. Cela évite
  // qu'une PWA restée ouverte affiche les données d'une ancienne compétition.
  if(S.activeTour&&S.tournaments.some(x=>String(x.id)===String(S.activeTour)))S.teamCompetitionId=S.activeTour;
  const t=S.teamCompetitionId?S.tournaments.find(x=>String(x.id)===String(S.teamCompetitionId))||null:null,att=$('#attendanceList'),box=$('#teamList');
  const note=$('#teamNoCreatePermission'),controls=$('#teamManagementControls');
  const compSel=$('#teamCompetitionSelect'),compStatus=$('#teamCompetitionStatus');
  att.innerHTML='';box.innerHTML='';

  const competitions=S.tournaments
    .slice()
    .sort((a,b)=>String(b.tournament_date).localeCompare(String(a.tournament_date)));
  if(compSel){
    const keep=S.teamCompetitionId||'';
    compSel.innerHTML='<option value="">Choisir une compétition</option>'+competitions.map(c=>{
      const kind=c.format==='league'?'🏁 Swé de Ligue':'⚽ Tournoi';
      return '<option value="'+c.id+'">'+kind+' • '+esc(c.name||c.tournament_date)+' • '+esc(c.tournament_date)+(c.status==='finished'?' • terminé':'')+'</option>';
    }).join('');
    if(competitions.some(c=>c.id===keep))compSel.value=keep;
    compSel.onchange=async()=>{
      const id=compSel.value;
      if(!id){
        S.teamCompetitionId=null;
        renderTeams();return;
      }
      S.teamCompetitionId=id;
      S.activeTour=id;
      compSel.disabled=true;
      await loadTournament();
      if(hasAdminOps()||(isCoorg()&&S.myPermissions.can_generate_teams)){
        try{await syncTournamentSubstitutes(id);await loadTournament()}catch(error){console.warn('substitute synchronization',error)}
      }
      compSel.disabled=false;
      renderTeams();
      renderHome();
    };
  }

  const attendanceCard=$('#attendanceAdminCard');
  if(!t){
    if(compStatus)compStatus.innerHTML='<span style="color:#64748b">Sélectionne une compétition pour afficher les équipes et les joueurs inscrits.</span>';
    att.innerHTML='';
    box.innerHTML='';
    if(note)note.classList.add('hidden');
    if(controls)controls.classList.add('hidden');
    if(attendanceCard)attendanceCard.classList.add('hidden');
    return;
  }
  if(attendanceCard)attendanceCard.classList.remove('hidden');
  if(compStatus){
    const confirmedCount=S.tPlayers.filter(tp=>tp.present&&tp.registration_status!=='waitlist').length;
    const plan=t.format==='league'?null:tournamentAutoPlan(confirmedCount,t);
    compStatus.innerHTML='<b>'+esc(t.format==='league'?'Swé de Ligue':'Tournoi')+' :</b> '+esc(t.name||t.tournament_date)+' • '+esc(t.tournament_date)+
      (plan?'<div class="player" style="margin-top:8px;background:#eef8f2"><b>⚙️ Configuration automatique avec '+confirmedCount+' inscrit'+(confirmedCount>1?'s':'')+'</b><div class="muted" style="margin-top:5px">'+plan.teams+' équipes • '+plan.pitches+' terrain'+(plan.pitches>1?'s':'')+(plan.subs?' • '+plan.subs+' remplaçant'+(plan.subs>1?'s':'')+(plan.dedicated?' attitré':' commun')+(plan.subs>1?'s':'')+' (derniers inscrits)':'')+'<br>Règle : '+esc(plan.rule)+(plan.subs?(plan.dedicated?'<br>Un remplaçant par équipe, rotation à cinq sur le terrain.':'<br>Les remplaçants peuvent jouer pour n’importe quelle équipe.'):'')+'</div></div>':'');
  }

  const ppt=$('#playersPerTeam');
  if(ppt)ppt.classList.toggle('hidden',t.format!=='league');
  renderTeamReviewPanel(t);

  const canGenerate=hasAdminOps()||(isCoorg()&&S.myPermissions.can_generate_teams);
  const canFullEdit=hasAdminOps();

  if(controls)controls.classList.toggle('hidden',!canGenerate);
  const genBtn=$('#smartAutoTeams');if(genBtn&&t.format!=='league'&&S.workspaceFeatures.team_review_enabled&&hasGeneratedTournamentTeams()){genBtn.disabled=true;genBtn.title='Le tirage initial existe déjà. Utilise la validation collaborative ou annule la création.';}else if(genBtn){genBtn.disabled=false;genBtn.title='';}
  if(genBtn)genBtn.textContent=t.format==='league'?'Tirer les équipes au sort':'⚡ Générer équipes équilibrées';
  const publishBtn=$('#publishTeamsOnline'),withdrawBtn=$('#withdrawTeamsOnline94'),publicationState=$('#teamPublicationState94');
  const published=!!t.teams_published_at;
  const started=t.status==='finished'||(S.matches||[]).some(m=>m.started_at||m.finished_at||['started','live','in_progress','finished'].includes(m.status)||Number(m.home_score||0)!==0||Number(m.away_score||0)!==0);
  const reviewPending=['pending','redraw_requested'].includes(S.teamReviewState?.status||t.team_review_status);
  const canPublish=isAdmin()&&!published&&!reviewPending&&(S.teams||[]).length>0&&(S.teamPlayers||[]).length>0;
  if(publicationState){
    publicationState.textContent=published?'✅ Équipes publiées · visibles par les joueurs':'🔒 Brouillon · compositions privées jusqu’à la publication';
    publicationState.classList.toggle('success-note',published);
  }
  const setPublication=async(publish)=>{
    if(!isAdmin()||(publish?!canPublish:!published||started))return;
    if(!confirm(publish?'Publier les compositions actuelles ? Les joueurs pourront les consulter sur la feuille d’inscription et le suivi Live.':'Retirer la publication ? Les compositions resteront disponibles dans l’espace admin pour les réajustements.'))return;
    if(publishBtn)publishBtn.disabled=true;if(withdrawBtn)withdrawBtn.disabled=true;
    try{
      const {data,error}=await sb.rpc('admin_set_tournament_teams_publication_v94',{p_tournament_id:t.id,p_publish:publish});
      if(error)throw error;
      t.teams_published_at=data?.published_at||null;
      if(currentTour()?.id===t.id){await loadTournament();renderTeams();}
      toast(publish?'Équipes publiées ✅':'Publication retirée · équipes en brouillon');
    }catch(error){toast(error.message||'Modification impossible.');if(currentTour()?.id===t.id)renderTeams();}
  };
  if(publishBtn){
    publishBtn.classList.toggle('hidden',!isAdmin());
    publishBtn.textContent=published?'✅ Équipes publiées':'📣 Publier les équipes';
    publishBtn.disabled=!canPublish;
    publishBtn.title=published?'Les joueurs ont accès aux équipes.':reviewPending?'Valide d’abord la composition.':'Publier les compositions définitives.';
    publishBtn.onclick=()=>setPublication(true);
  }
  if(withdrawBtn){
    withdrawBtn.classList.toggle('hidden',!isAdmin()||!published||started);
    withdrawBtn.disabled=!isAdmin()||!published||started;
    withdrawBtn.onclick=()=>setPublication(false);
  }

  if(!canFullEdit){
    att.innerHTML='<div class="readonly-note">Tu peux consulter les joueurs inscrits et les équipes de cette compétition. La modification manuelle des présences reste réservée à l’administrateur.</div>';
    const registeredIds=new Set(S.tPlayers.filter(tp=>tp.present).map(tp=>tp.player_id));
    const registeredPlayers=S.players.filter(x=>x.active&&registeredIds.has(x.id));
    att.innerHTML+='<div class="muted" style="margin:10px 0 6px">'+(t.format==='league'
      ?'<b>Important :</b> cette liste contient uniquement les inscrits à ce Swé, pas tous les membres de la Ligue.'
      :'Liste des inscrits à ce tournoi.')+'</div>'+
      (registeredPlayers.map(x=>'<div class="player row">'+rosterPhoto39(x)+'<span style="flex:1">'+esc(playerDisplayName(x))+adminTag39(x,t.id,isPlannedParticipation88(t,S.tPlayers.find(tp=>tp.player_id===x.id)))+'</span><span class="guest-badge">'+((()=>{const z=S.tPlayers.find(tp=>tp.player_id===x.id);return z&&(z.registration_status==='waitlist'||z.is_substitute)})()?'Remplaçant':'Inscrit au Swé')+'</span></div>').join('')||'<p class="muted">Aucun inscrit à cette compétition.</p>');
  }else{
    const prs=presentIds();
    if(t.format==='league'){
      const sessionRows=S.tPlayers.filter(tp=>tp.present);
      att.innerHTML='<div class="readonly-note"><b>🏁 Inscrits à CE Swé de Ligue uniquement</b><div style="margin-top:5px">Être membre de la Ligue ne signifie pas participer automatiquement à ce Swé. Les membres de la Ligue qui ne se sont pas inscrits à ce Swé ne sont pas affichés ici.</div></div>'+
        (sessionRows.map(tp=>{
          const x=p(tp.player_id);if(!x)return '';
          return '<div class="player row">'+rosterPhoto39(x)+'<span style="flex:1">'+esc(playerDisplayName(x))+adminTag39(x,t.id,isPlannedParticipation88(t,tp))+'</span><span class="guest-badge">'+((tp.registration_status==='waitlist'||tp.is_substitute)?'Remplaçant':'Inscrit au Swé')+'</span></div>';
        }).join('')||'<p class="muted">Aucun joueur inscrit à ce Swé pour le moment.</p>');
    }else{
      S.players.filter(x=>x.active).forEach(x=>{
        const l=document.createElement('label');l.className='player row';
        const c=document.createElement('input');c.type='checkbox';c.style.width='auto';c.checked=prs.has(x.id);
        c.onchange=async()=>{
          const joining=c.checked;
          if(c.checked){
            const confirmed=S.tPlayers.filter(tp=>tp.present&&tp.registration_status!=='waitlist'&&tp.player_id!==x.id).length;
            const status=confirmed<(t.max_players||20)?'confirmed':'waitlist';
            const {error}=await sb.from('tournament_players').upsert({tournament_id:t.id,player_id:x.id,present:true,registration_status:status,registered_at:new Date().toISOString()},{onConflict:'tournament_id,player_id'});
            if(error)return toast(error.message);
          }else{
            const {error}=await sb.from('tournament_players').update({present:false,registration_status:'cancelled',deregistered_at:new Date().toISOString()}).eq('tournament_id',t.id).eq('player_id',x.id);
            if(error)return toast(error.message);
          }
          try{await syncTournamentSubstitutes(t.id)}catch(error){c.checked=!joining;return toast(error.message)}
          await loadTournament();renderAll();

          const fresh=S.tPlayers.find(tp=>String(tp.player_id)===String(x.id));
          toast(joining?(fresh?.registration_status==='waitlist'||fresh?.is_substitute?'Joueur ajouté comme remplaçant 🟠':'Joueur ajouté aux confirmés ✅'):'Joueur retiré du tournoi.');
        };
        const tp=S.tPlayers.find(z=>z.player_id===x.id);
        const label=document.createElement('span');label.style.flex='1';label.textContent=playerDisplayName(x);
        if(tp?.registration_status==='waitlist'&&tp?.present){
          const badge=document.createElement('span');badge.className='guest-badge';badge.textContent='Liste d’attente';
          label.appendChild(document.createTextNode(' '));label.appendChild(badge);
        }else if(tp?.is_substitute&&tp?.present){
          const badge=document.createElement('span');badge.className='guest-badge';badge.textContent='Remplaçant';
          badge.style.background='#fff7ed';badge.style.borderColor='#fed7aa';badge.style.color='#b45309';
          label.appendChild(document.createTextNode(' '));label.appendChild(badge);
        }else if(tp&&!tp.present&&tp.registration_status==='cancelled'){
          const badge=document.createElement('span');badge.className='guest-badge';badge.textContent='Désinscrit';
          badge.style.background='#fff1f2';badge.style.borderColor='#fecdd3';badge.style.color='#be123c';
          label.appendChild(document.createTextNode(' '));label.appendChild(badge);
          if(tp.deregistered_at){
            const d=new Date(tp.deregistered_at);
            if(!Number.isNaN(d.getTime())){
              const when=document.createElement('small');when.className='muted';when.textContent=' • '+d.toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
              label.appendChild(when);
            }
          }
        }
        l.append(c,label);att.appendChild(l);
      });
    }
  }

  if(!S.teams.length){
    if(note){
      if(canGenerate){
        note.classList.add('hidden');
      }else{
        note.classList.remove('hidden');
        note.innerHTML='<b>ℹ️ Les équipes ne sont pas encore créées.</b><div style="margin-top:5px">Tu peux consulter les inscrits, mais ton compte co-organisateur n’a pas l’autorisation de créer ou générer les équipes. L’administrateur doit les créer ou t’accorder le droit « Générer les équipes ».</div>';
      }
    }
    box.innerHTML=canGenerate
      ? '<p class="muted">Aucune équipe créée pour cette compétition. Tu peux les créer ou les générer ci-dessus.</p>'
      : '';
    return;
  }

  if(note)note.classList.add('hidden');
  const prs=presentIds();

  S.teams.forEach(team=>{
    const d=document.createElement('div');d.className='team swe-team-card';
    const bg=sweTeamColor(team),fg=sweTeamTextColor(bg),colorLabel=sweTeamColorLabel(team);
    d.style.setProperty('--team-color',bg);
    const head=document.createElement('div');head.className='row swe-team-card-head';head.style.justifyContent='space-between';head.style.background=bg;head.style.color=fg;
    const titleWrap=document.createElement('div');
    const title=document.createElement('b');title.innerHTML=esc(team.name)+' <span class="team-color-name">• '+esc(colorLabel)+'</span>';titleWrap.appendChild(title);
    const score=S.teamBalanceScores.find(x=>String(x.team_id)===String(team.id));
    if(score){
      const meta=document.createElement('div');meta.className='team-balance-badges';
      meta.innerHTML='<span class="chien-boul-badge">'+esc(chienBoulLabel(score.team_score))+'</span><span class="team-mention">'+esc(score.mention||'Équipe qui peut surprendre')+'</span>'+(Number(score.free_slots||0)>0?'<span class="team-free">'+Number(score.free_slots)+' place'+(Number(score.free_slots)>1?'s':'')+' libre'+(Number(score.free_slots)>1?'s':'')+'</span>':'<span class="team-locked">Équipe complète</span>');
      titleWrap.appendChild(meta);
    }
    head.appendChild(titleWrap);

    if(canFullEdit){
      const rename=document.createElement('button');rename.textContent='✏️ Renommer';rename.className='secondary';
      rename.onclick=async()=>{
        const next=prompt('Nouveau nom de l’équipe',team.name);
        if(next===null)return;
        const name=next.trim();
        if(!name||name.length>40)return toast('Le nom doit contenir entre 1 et 40 caractères.');
        rename.disabled=true;
        const {error}=await sb.from('teams').update({name}).eq('id',team.id).select('id').single();
        if(error){rename.disabled=false;return toast(error.message)}
        await loadTournament();renderAll();toast('Équipe renommée ✅');
      };
      const del=document.createElement('button');del.textContent='Supprimer';del.className='danger';
      del.onclick=async()=>{
        const hasMatches=S.matches.some(m=>m.home_team_id===team.id||m.away_team_id===team.id);
        const msg=hasMatches
          ? 'Supprimer cette équipe ? Les matchs, buts et statistiques liés à cette équipe seront aussi supprimés.'
          : 'Supprimer cette équipe ?';
        if(!confirm(msg))return;
        del.disabled=true;
        const {error}=await sb.from('teams').delete().eq('id',team.id);
        if(error){del.disabled=false;return toast(error.message)}
        await syncTournamentSubstitutes(t.id);await loadTournament();
        if(t.format!=='league'&&Number(t.generated_team_count||0)>0&&!hasGeneratedTournamentTeams()){
          const reset=await sb.rpc('admin_cancel_tournament_team_generation',{p_tournament_id:t.id});
          if(reset.error)return toast('Équipe supprimée, mais le tirage doit être annulé depuis le panneau de validation.');
          await loadAll();S.activeTour=t.id;S.teamCompetitionId=t.id;await loadTournament();
        }
        renderAll();toast('Équipe supprimée ✅');
      };
      head.append(rename,del);
    }
    d.appendChild(head);

    if(canFullEdit){
      const sel=document.createElement('select');
      sel.innerHTML='<option value="">Ajouter un joueur inscrit...</option>'+S.players.filter(x=>prs.has(x.id)&&!S.teamPlayers.some(tp=>tp.player_id===x.id)).map(x=>{
        const guest=x.is_group_member===false||(x.temporary_league_member&&x.league_origin_id===t.league_id);
        const participation=guest?guestTeamTournamentLabel(x.id,t):'';
        return '<option value="'+x.id+'">'+esc(playerDisplayName(x))+(participation?' • '+participation:'')+'</option>';
      }).join('');
      sel.onchange=async()=>{
        if(!sel.value)return;
        if(!crownDedicatedReserves(t)&&teamPlayerIds(team.id).length>=Number(t.team_size||5))return toast('Cette équipe est complète. Retire d’abord un joueur pour effectuer un remplacement.');
        const {error}=crownDedicatedReserves(t)?await sb.rpc('manager_assign_tournament_player_to_team',{p_team_id:team.id,p_player_id:sel.value}):await sb.from('team_players').insert({team_id:team.id,player_id:sel.value});
        if(error)return toast(error.message);
        try{await syncTournamentSubstitutes(t.id)}catch(e){return toast(e.message)}
        await loadTournament();renderTeams();
      };
      d.appendChild(sel);
    }

    teamPlayerIds(team.id).forEach(id=>{
      const pl=p(id);if(!pl)return;
      const r=document.createElement('div');
      r.dataset.teamPlayerId=pl.id;
      r.className='row small '+(pl.is_group_member===false?'guest-row':'');
      r.innerHTML=playerAvatarHtml(pl)+'<span data-team-player-label style="flex:1">'+esc(playerDisplayName(pl))+(crownDedicatedReserves(t)&&S.teamPlayers.some(tp=>tp.team_id===team.id&&tp.player_id===pl.id&&tp.is_crown_reserve)?' <span class="guest-badge">Remplaçant attitré</span>':'')+(pl.is_group_member===false?' <span class="guest-badge">Guest</span>':'')+'</span>';
      if(canFullEdit){
        const b=document.createElement('button');b.textContent='×';
        b.onclick=async()=>{const {error}=await sb.from('team_players').delete().eq('team_id',team.id).eq('player_id',id);if(error)return toast(error.message);try{await syncTournamentSubstitutes(t.id)}catch(e){return toast(e.message)}await loadTournament();renderTeams();};
        r.appendChild(b);
      }
      d.appendChild(r);
    });
    box.appendChild(d);
  });

  const commonSubs=tournamentCommonSubstitutes();
  if(commonSubs.length){
    const sub=document.createElement('div');sub.className='team swe-substitutes-card';
    sub.innerHTML='<div class="swe-substitutes-head"><b>'+(crownDedicatedReserves(t)?'🟠 Remplaçants à affecter':'🟠 Remplaçants communs')+'</b><span>'+(crownDedicatedReserves(t)?'Un par équipe':'Peuvent entrer dans n’importe quelle équipe')+'</span></div><div class="swe-substitutes-list">'+commonSubs.map(pl=>'<span>↪ '+esc(playerDisplayName(pl))+(pl.is_group_member===false?' <em>Guest</em>':'')+'</span>').join('')+'</div>';
    box.appendChild(sub);
  }
  document.dispatchEvent(new Event('swe:team-rosters-rendered'));
}

function exportTeamsToPdf(){
  const t=currentTour();
  if(!t)return toast('Choisis d’abord une compétition.');
  if(!S.teams.length)return toast('Aucune équipe à exporter.');
  const subs=tournamentCommonSubstitutes();
  const cards=S.teams.map(team=>{
    const bg=sweTeamColor(team),fg=sweTeamTextColor(bg),label=sweTeamColorLabel(team);
    const score=S.teamBalanceScores.find(x=>String(x.team_id)===String(team.id));
    const names=teamPlayerIds(team.id).map(id=>p(id)).filter(Boolean).map(pl=>'<li>'+esc(playerDisplayName(pl))+(pl.is_group_member===false?' <small>Guest</small>':'')+'</li>').join('');
    return '<section class="team"><header style="background:'+bg+';color:'+fg+'"><strong>👕 '+esc(team.name)+'</strong><span>'+esc(label)+'</span></header>'+(score?'<div class="academy">'+esc(chienBoulLabel(score.team_score))+(score.mention?' • '+esc(score.mention):'')+'</div>':'')+'<ol>'+(names||'<li>Aucun joueur</li>')+'</ol></section>';
  }).join('');
  const subHtml=subs.length?'<section class="subs"><h2>🟠 Remplaçants communs</h2><p>Peuvent jouer pour n’importe quelle équipe.</p><div>'+subs.map(pl=>'<span>'+esc(playerDisplayName(pl))+'</span>').join('')+'</div></section>':'';
  const w=window.open('','_blank','noopener,noreferrer');
  if(!w)return toast('Autorise les fenêtres pop-up pour générer le PDF.');
  const title='Équipes - '+esc(t.name||t.tournament_date||'SWÉ');
  w.document.open();
  w.document.write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>'+title+'</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#17251f;margin:0}h1{margin:0;font-size:25px}.meta{color:#66756e;margin:5px 0 18px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.team{border:1px solid #d9e2dd;border-radius:12px;overflow:hidden;break-inside:avoid}.team header{padding:12px 14px;display:flex;justify-content:space-between;gap:12px;font-size:17px}.team header span{font-weight:700}.academy{padding:8px 14px;background:#fff8df;font-weight:700;font-size:13px}.team ol{margin:10px 0 12px;padding:0 14px 0 36px}.team li{padding:4px 0}.team small{color:#777}.subs{margin-top:14px;padding:12px 14px;border:2px dashed #f59e0b;border-radius:12px;background:#fff8eb;break-inside:avoid}.subs h2{font-size:17px;margin:0 0 3px}.subs p{margin:0 0 8px;color:#8a5a00}.subs div{display:flex;flex-wrap:wrap;gap:7px}.subs span{background:#fff;border:1px solid #f6c65b;border-radius:999px;padding:6px 10px;font-weight:700}.foot{margin-top:18px;border-top:1px solid #ddd;padding-top:8px;color:#777;font-size:11px}@media print{button{display:none}}@media(max-width:650px){.grid{grid-template-columns:1fr}}</style></head><body><h1>⚽ SWÉ TOURNAMENT - Équipes</h1><div class="meta">'+esc(t.name||'')+' • '+esc(t.tournament_date||'')+'</div><div class="grid">'+cards+'</div>'+subHtml+'<div class="foot">🐶⚽ Équilibre selon Chien Boul Academy • Généré par SWÉ Tournament</div><script>setTimeout(()=>window.print(),250)<\/script></body></html>');
  w.document.close();
}
const exportTeamsPdfBtn=$('#exportTeamsPdf');if(exportTeamsPdfBtn)exportTeamsPdfBtn.onclick=exportTeamsToPdf;

$('#addTeam').onclick=async()=>{
  if(!(hasAdminOps()||(isCoorg()&&S.myPermissions.can_generate_teams)))return toast('Tu n’as pas l’autorisation de créer une équipe.');
  const t=currentTour(),name=$('#teamName').value.trim(),color=$('#teamColor').value;
  if(!t)return toast('Choisis d’abord le tournoi ou le Swé de Ligue concerné.');
  if(!name)return toast('Indique le nom de l’équipe.');
  const {error}=await sb.from('teams').insert({tournament_id:t.id,name,color});
  if(error)return toast(error.message);
  $('#teamName').value='';
  await loadTournament();renderTeams();toast('Équipe créée pour « '+(t.name||t.tournament_date)+' » ✅');
};
async function runSmartTeamGeneration(isRedraw=false){
  if(currentTour()?.format==='fast_conquest')return window.SWE_FAST_CONQUEST?.act('generate');
  if(isRedraw&&!isAdmin())return toast('Seul l’administrateur peut appliquer un nouveau tirage.');
  if(isCoorg()&&!hasTemporaryAdmin()&&!S.myPermissions.can_generate_teams)return toast('Tu n’es pas autorisé à générer les équipes.');
  const t=currentTour();if(!t)return toast('Choisis d’abord le tournoi ou le Swé de Ligue concerné.');
  if(!isRedraw&&t.format!=='league'&&S.workspaceFeatures.team_review_enabled&&hasGeneratedTournamentTeams())return toast('Un tirage existe déjà. Utilise la validation collaborative ou annule la création avant de repartir de zéro.');
  if(isRedraw&&S.teamReviewState?.status!=='redraw_requested')return toast('Aucun nouveau tirage n’a été demandé.');
  const confirmed=S.tPlayers.filter(tp=>tp.present&&tp.registration_status!=='waitlist').length;
  if(t.format!=='league'&&confirmed<10)return toast('Il faut au moins 10 joueurs confirmés pour créer 2 équipes.');
  if(t.format==='league'&&confirmed<4)return toast('Il faut au moins 4 joueurs confirmés.');
  const perTeam=Math.max(2,Math.min(11,Number($('#playersPerTeam').value)||5));
  const message=isRedraw?'Appliquer un nouveau tirage ?\n\nCe tirage consommera 1 des nouveaux tirages autorisés pour ce tournoi et relancera une fenêtre d’avis d’une heure.':'Générer les équipes ?\n\n• Les équipes préformées complètes restent intactes.\n• Les joueurs ayant déjà accepté leur équipe restent verrouillés.\n• Les invitations non confirmées et les inscrits en équipe aléatoire sont redistribués.\n• Les places libres sont complétées en recherchant le meilleur équilibre.\n• Les anciens matchs/buts liés à une ancienne répartition seront supprimés.';
  if(t.format==='league'){
    if(S.teams.length||S.matches.length)return toast('Le tirage est déjà effectué.');
    if(!confirm('Clore les inscriptions et tirer les équipes au sort ?'))return;
  }else if((isRedraw||S.matches.length||S.teams.length)&&!confirm(message))return;
  const btn=isRedraw?$('#applyTeamRedraw'):$('#smartAutoTeams');if(btn){btn.disabled=true;btn.textContent=isRedraw?'Nouveau tirage…':'Génération…';}
  try{
    const targetId=t.id;
    S.activeTour=targetId;S.teamCompetitionId=targetId;
    if(t.format!=='league'&&t.team_review_requested&&S.workspaceFeatures.team_review_enabled&&isAdmin()){
      const configured=await sb.rpc('admin_configure_tournament_team_review',{p_tournament_id:targetId,p_max_redraws:Math.min(4,Number(t.max_team_redraws??4)),p_requested:true,p_duration_minutes:60});
      if(configured.error)throw configured.error;
    }
    const call=t.format==='league'?sb.rpc('league_action66',{tid66:t.id,act:'draw'}):sb.rpc('generate_swe_tournament_teams',{p_tournament_id:t.id});
    const {data,error}=await call;if(error)throw error;
    let reviewError=null;
    if(t.format!=='league'&&t.team_review_requested&&S.workspaceFeatures.team_review_enabled){
      const review=await sb.rpc('start_tournament_team_review',{p_tournament_id:t.id,p_is_redraw:!!isRedraw});
      reviewError=review.error||null;
    }
    await loadAll();S.activeTour=targetId;S.teamCompetitionId=targetId;await loadTournament();renderAll();setView('teams');
    const n=Number(data?.team_count||S.teams.length||0);
    if(t.format==='league')$('#teamBalanceInfo').textContent='Deux équipes tirées au sort pour ce SWÉ.';
    else{
      const subs=Number(data?.substitute_count||0),pitches=Number(data?.pitch_count||1),scores=(data?.team_scores||[]).map(x=>x.team_name+' '+(Number(x.score||0)*2).toFixed(1)+'/10 • '+x.mention).join(' · ');
      $('#teamBalanceInfo').innerHTML='<b>'+n+' équipes • '+pitches+' terrain'+(pitches>1?'s':'')+'</b>'+(subs?' • '+subs+' remplaçant'+(subs>1?'s':'')+' parmi les derniers inscrits':'')+'<br>🔒 Les équipes complètes et les joueurs ayant accepté leur place ont été conservés. Les autres joueurs ont été répartis dans les places libres pour équilibrer les niveaux.'+(scores?'<br><b>⚖️ Note moyenne équipes :</b> '+esc(scores):'')+'<br>Règle automatique : '+(data?.odd_team_rule?'2 buts d’écart = l’équipe dehors rentre, sinon 10 min maximum.':'matchs de 10 min.')+(t.team_review_requested&&S.workspaceFeatures.team_review_enabled?(reviewError?'<br><b>⚠️ Avis des co-gestionnaires :</b> les équipes sont créées, mais le lancement des votes a échoué. Relance la page puis réessaie.':'<br><b>🗳️ Validation :</b> les équipes restent masquées du lien public pendant la fenêtre d’avis des co-gestionnaires présents.'):'<br><b>👑 Composition administrateur :</b> les équipes sont publiées directement, sans vote.');
    }
    toast(reviewError?'Équipes générées, mais les votes n’ont pas démarré : '+reviewError.message:(isRedraw?'Nouveau tirage créé. Nouvelle fenêtre d’avis ouverte ✅':(t.team_review_requested?'Équipes générées • avis des co-gestionnaires ouvert ✅':n+' équipes générées et publiées ✅')));
  }catch(e){toast(e.message||'Impossible de générer les équipes')}
  finally{if(btn){btn.disabled=false;btn.textContent=isRedraw?'🔄 Refaire le tirage':t.format==='league'?'Tirer les équipes au sort':'⚡ Générer équipes équilibrées';}}
}
$('#smartAutoTeams').onclick=()=>runSmartTeamGeneration(false);

function matchOptions(){return '<option value="">Choisir</option>'+S.teams.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join('')}
function buildMatchPlayerManager(match,home,away){
  const wrap=document.createElement('div');
  wrap.className='player match-player-manager';
  wrap.style.marginTop='12px';
  wrap.style.background='#f8fbf9';
  const canMove=canEditCurrentMatches();
  const rows=S.matchAssignments.filter(a=>String(a.match_id)===String(match.id));
  const assignedMap=new Map(rows.map(a=>[a.player_id,a.team_id||'']));
  const homeBase=new Set(teamPlayerIds(home.id).map(String));
  const awayBase=new Set(teamPlayerIds(away.id).map(String));
  const tournamentPlayers=S.tPlayers.filter(tp=>tp.present&&tp.registration_status!=='waitlist')
    .map(tp=>({tp,pl:p(tp.player_id)})).filter(x=>x.pl)
    .sort((a,b)=>String(a.pl.name).localeCompare(String(b.pl.name)));
  const starters=tournamentPlayers.filter(({pl})=>homeBase.has(String(pl.id))||awayBase.has(String(pl.id))||[home.id,away.id].map(String).includes(String(assignedMap.get(pl.id)||'')));
  const dedicated=crownDedicatedReserves(currentTour());
  const substitutes=dedicated?[]:tournamentPlayers.filter(({pl})=>!starters.some(x=>String(x.pl.id)===String(pl.id)));

  wrap.innerHTML='<div class="row" style="justify-content:space-between"><div><b>🔄 Composition du match</b><div class="muted">Les listes sont repliées pour garder la page lisible pendant la saisie des scores.</div></div></div>';
  const formula=document.createElement('div');formula.className='muted';formula.style.marginTop='6px';
  if(S.workspaceFeatures.player_ratings_enabled)formula.innerHTML='⭐ Note automatique : victoire 6 • nul 5 • défaite 4 • +1/but • +0,5/passe • maximum 10.';
  wrap.appendChild(formula);

  const makePlayerRow=({tp,pl})=>{
    const currentTeam=assignedMap.has(pl.id)?assignedMap.get(pl.id):(homeBase.has(String(pl.id))?home.id:(awayBase.has(String(pl.id))?away.id:''));
    const row=document.createElement('div');row.className='row small match-player-row';row.style.padding='7px 0';row.style.borderBottom='1px solid #edf2ef';
    const name=document.createElement('span');name.style.flex='1';name.innerHTML='<b>'+esc(pl.name)+'</b>'+(tp.is_substitute?' <span class="guest-badge">'+(dedicated?'Remplaçant attitré':'Remplaçant commun')+'</span>':'');
    const sel=document.createElement('select');sel.className='match-player-team-select';sel.disabled=!canMove;
    sel.innerHTML='<option value="">Hors match / remplaçant</option>'+(!dedicated||homeBase.has(String(pl.id))?'<option value="'+home.id+'">'+esc(home.name)+'</option>':'')+(!dedicated||awayBase.has(String(pl.id))?'<option value="'+away.id+'">'+esc(away.name)+'</option>':'');
    sel.value=currentTeam||'';
    const future=document.createElement('label');future.className='row match-future-label';future.style.justifyContent='flex-start';future.style.gap='4px';future.style.fontSize='11px';
    const cb=document.createElement('input');cb.type='checkbox';cb.style.width='auto';cb.disabled=!canMove;future.append(cb,document.createTextNode(' matchs suivants'));
    const save=document.createElement('button');save.textContent='Déplacer';save.className='smallbtn';save.disabled=!canMove;
    save.onclick=async()=>{save.disabled=true;const {error}=await sb.rpc('set_match_player_assignment',{p_match_id:match.id,p_player_id:pl.id,p_team_id:sel.value||null,p_apply_future:cb.checked});if(error){save.disabled=false;return toast(error.message)}await loadTournament();renderMatches();toast(cb.checked?'Joueur déplacé pour ce match et les suivants ✅':'Joueur déplacé pour ce match ✅');};
    row.append(name,sel,future,save);return row;
  };
  const makeDetails=(title,items,cls)=>{
    const det=document.createElement('details');det.className='match-player-details '+cls;
    const sum=document.createElement('summary');sum.innerHTML='<b>'+title+'</b><span class="muted">'+items.length+' joueur'+(items.length>1?'s':'')+'</span>';det.appendChild(sum);
    const list=document.createElement('div');list.className='match-player-list';items.forEach(x=>list.appendChild(makePlayerRow(x)));det.appendChild(list);return det;
  };
  wrap.appendChild(makeDetails('👥 Joueurs des 2 équipes',starters,'match-starters-details'));
  if(substitutes.length)wrap.appendChild(makeDetails('🟠 Remplaçants du tournoi',substitutes,'match-subs-details'));

  if(S.workspaceFeatures.player_ratings_enabled){
    const notes=document.createElement('details');notes.className='match-player-details match-notes-details';
    const rated=S.matchAssignments.filter(a=>a.match_id===match.id&&a.team_id).map(a=>{const pl=p(a.player_id),rr=ratingForMatchPlayer(match,a.player_id,a.team_id,S.goals);return pl&&rr?{pl,rr,team:a.team_id}:null;}).filter(Boolean).sort((a,b)=>b.rr.rating-a.rr.rating||a.pl.name.localeCompare(b.pl.name));
    notes.innerHTML='<summary><b>⭐ Notes des joueurs</b><span class="muted">'+rated.length+' évalué'+(rated.length>1?'s':'')+'</span></summary><div class="muted" style="padding:8px 2px">'+(rated.length?rated.map(x=>esc(x.pl.name)+' <b>'+x.rr.rating.toFixed(1)+'/10</b> ('+x.rr.result+' • ⚽ '+x.rr.goals+' • 🎯 '+x.rr.assists+')').join('<br>'):'Aucune note calculable pour le moment.')+'</div>';
    wrap.appendChild(notes);
  }
  return wrap;
}

function renderMatches(){
  const current=currentTour();
  window.SWEPitchRoles?.mountMatches(current);
  const selector=$('#matchCompetitionSelect');
  const selectorStatus=$('#matchCompetitionStatus');
  const accessHelp=$('#matchAccessHelp');
  const eligible=S.tournaments
    .filter(t=>t.status!=='finished')
    .sort((a,b)=>String(a.tournament_date).localeCompare(String(b.tournament_date)));
  if(selector){
    const keep=current?.id||'';
    selector.innerHTML='<option value="">Choisir une compétition</option>'+eligible.map(t=>{
      const kind=t.format==='league'?'🏁 Swé de Ligue':'⚽ Tournoi';
      return '<option value="'+t.id+'">'+kind+' • '+esc(t.name||t.tournament_date)+' • '+esc(t.tournament_date)+'</option>';
    }).join('');
    if(eligible.some(t=>t.id===keep))selector.value=keep;
    selector.onchange=async()=>{
      const id=selector.value;
      if(!id)return;
      S.activeTour=id;
      selector.disabled=true;
      await loadTournament();
      selector.disabled=false;
      renderMatches();
      renderHome();
    };
  }
  if(accessHelp&&isCoorg()&&!hasTemporaryAdmin()&&S.myPermissions.can_enter_scores){
    accessHelp.innerHTML='Ton profil est autorisé à <b>saisir les scores et les buteurs/passeurs pendant les matchs</b>. Choisis la compétition ci-dessous.';
  }
  if(selectorStatus){
    if(current){
      selectorStatus.innerHTML=(current.format==='league'?'Swé de Ligue : ':'Tournoi : ')+esc(current.name||current.tournament_date)+' • '+S.matches.length+' match'+(S.matches.length>1?'s':'')+
        (current.format!=='league'&&S.teams.length
          ?'<div class="player" style="margin-top:8px;background:#fff8e8;border:1px solid #f2d18a"><b>⏱️ Règle de rotation automatique</b><div class="muted" style="margin-top:5px">'+
             (S.teams.length%2
               ?'Nombre d’équipes impair ('+S.teams.length+') : <b>2 buts d’écart = l’équipe dehors rentre</b>. Sinon, le match s’arrête à <b>10 minutes</b>.'
               :'Nombre d’équipes pair ('+S.teams.length+') : tous les matchs durent <b>10 minutes</b>.')+
           '</div></div>'
          :'');
    }else selectorStatus.textContent='Aucune compétition sélectionnée.';
  }
  const isLeagueMatch=current?.format==='league';
  const req=$('#leaguePitchRequirement');
  if(req)req.classList.toggle('hidden',!isLeagueMatch);
  const kingPrep=current?.format==='swe_crown'||current?.format==='king_of_pitch'&&!current.rotation_state?.initialized&&S.teams.length>=3&&S.teams.length<=7;
  const createAdminCard=$('#matchCreateAdminCard');
  if(createAdminCard)createAdminCard.classList.toggle('swe-king-opening-hidden102',!!kingPrep);
  const rr=$('#roundRobin');
  if(rr){
    const autoRotation=current?.format==='swe_crown'||current?.format==='king_of_pitch'&&(current.rotation_state?.initialized||kingPrep);
    rr.classList.toggle('hidden',!!autoRotation);
    rr.disabled=!!isLeagueMatch||!!autoRotation;
    rr.title=autoRotation?'Termine les matchs en cours : le circuit crée la suite automatiquement.':isLeagueMatch?'En Ligue, crée chaque match individuellement afin d’indiquer son terrain.':'';
  }
  $('#homeTeam').innerHTML=matchOptions();
  $('#awayTeam').innerHTML=matchOptions();
  const box=$('#matchesList');box.innerHTML='';
  if(S.workspace&&current){
    const resetWrap=document.createElement('div');resetWrap.className='player';resetWrap.style.marginBottom='12px';resetWrap.style.background='#fff4f4';resetWrap.style.border='1px solid #f2aaaa';
    const resetText=document.createElement('div');resetText.innerHTML='<b>⚠️ Réinitialiser les matchs</b><div class="muted" style="margin-top:4px">Supprime tous les matchs de ce tournoi, y compris ceux en cours ou terminés. Les équipes et les inscriptions restent intactes.</div>';
    const reset=document.createElement('button');reset.type='button';reset.className='danger';reset.textContent='Réinitialiser tous les matchs à 0';
    reset.onclick=async()=>{
      const count=S.matches.length;
      if(!count)return toast('Aucun match à supprimer pour ce tournoi.');
      if(!confirm('Réinitialiser '+count+' match'+(count>1?'s':'')+' ? Cette action supprime aussi les scores, buts et feuilles de match.'))return;
      const typed=prompt('Pour confirmer, saisis exactement REINITIALISER');
      if(typed!=='REINITIALISER')return toast('Réinitialisation annulée.');
      reset.disabled=true;
      const {data,error}=await sb.rpc('admin_reset_tournament_matches_v1',{p_tournament_id:current.id});
      reset.disabled=false;
      if(error)return toast(error.message);
      await loadTournament();renderAll();
      toast((data?.deleted_matches||count)+' match'+((data?.deleted_matches||count)>1?'s supprimés':' supprimé')+' — tournoi remis à zéro ✅');
    };
    resetWrap.append(resetText,reset);box.appendChild(resetWrap);
  }
  S.matches.forEach((m,i)=>{
    const home=tm(m.home_team_id),away=tm(m.away_team_id);if(!home||!away)return;
    const d=document.createElement('div');d.className='card match';d.dataset.matchId=m.id;
    const matchFinished=m.status==='finished';
    d.innerHTML='<div class="muted">Match '+(i+1)+(m.pitch?' • '+esc(m.pitch):'')+(m.round_label?' • '+esc(m.round_label):'')+'</div><div class="row" style="justify-content:space-between"><b>'+esc(home.name)+'</b><span class="score">'+m.home_score+' - '+m.away_score+'</span><b>'+esc(away.name)+'</b></div>'+(matchFinished?'<div class="guest-badge" style="margin-top:8px;background:#e8f7ec;color:#176a36">✅ MATCH TERMINÉ</div>':'');
    if(canEditCurrentMatches()&&!matchFinished){
      const scoreEdit=document.createElement('div');scoreEdit.className='grid g3';scoreEdit.style.marginTop='10px';
      const hs=document.createElement('input'),ascore=document.createElement('input'),saveScore=document.createElement('button'),finishMatch=document.createElement('button');
      hs.type='number';hs.min='0';hs.value=Number(m.home_score||0);hs.placeholder=home.name;
      ascore.type='number';ascore.min='0';ascore.value=Number(m.away_score||0);ascore.placeholder=away.name;
      saveScore.textContent='💾 Enregistrer le score';
      saveScore.onclick=async()=>{saveScore.disabled=true;const {error}=await sb.from('matches').update({home_score:Math.max(0,Number(hs.value)||0),away_score:Math.max(0,Number(ascore.value)||0)}).eq('id',m.id);if(error){saveScore.disabled=false;return toast(error.message)}await loadTournament();renderMatches();toast('Score enregistré. Termine le match quand il est fini.');};
      finishMatch.textContent='✅ Terminer le match';finishMatch.className='primary';
      finishMatch.onclick=async()=>{const homeScore=Math.max(0,Number(hs.value)||0),awayScore=Math.max(0,Number(ascore.value)||0);finishMatch.disabled=true;const scoreUpdate=await sb.from('matches').update({home_score:homeScore,away_score:awayScore}).eq('id',m.id);if(scoreUpdate.error){finishMatch.disabled=false;return toast(scoreUpdate.error.message);}let error=null;if(current?.format==='conquest'&&m.competition_type==='conquest_playoff'){let winner=null;if(homeScore===awayScore){winner=confirm('Match nul : '+home.name+' a gagné aux tirs au but ?\nOK = '+home.name+' • Annuler = '+away.name)?m.home_team_id:m.away_team_id;}const out=await sb.rpc('conquest_finish_match_v2',{p_match_id:m.id,p_tie_break_winner_team_id:winner});error=out.error;}else{const fields={status:'finished',finished_at:new Date().toISOString()};if(current?.format==='king_of_pitch'){if(typeof window.SWEKingResolveTie!=='function'){finishMatch.disabled=false;return toast('Actualise la page pour charger les règles du Roi.');}const decision=await window.SWEKingResolveTie(m,home.name,away.name,homeScore,awayScore);if(!decision){finishMatch.disabled=false;return;}Object.assign(fields,decision);}const out=await sb.from('matches').update(fields).eq('id',m.id);error=out.error;}if(error){finishMatch.disabled=false;return toast(error.message);}await loadAll();toast('Match terminé ✅');};
      scoreEdit.append(hs,ascore,saveScore,finishMatch);d.appendChild(scoreEdit);
    }
    d.appendChild(buildMatchPlayerManager(m,home,away));

    if(current?.format!=='swe_crown'&&canManageMatchStructure()&&!(current?.rotation_state?.opening_prepared&&!current.rotation_state?.initialized&&m.rotation_generated)){
      const actions=document.createElement('div');actions.className='row';actions.style.marginTop='8px';
      const edit=document.createElement('button');edit.textContent='Modifier';
      const del=document.createElement('button');del.textContent='Supprimer';del.className='danger';
      actions.append(edit,del);d.appendChild(actions);

      edit.onclick=async()=>{
        const editor=document.createElement('div');editor.className='grid g2';editor.style.marginTop='8px';
        const hs=document.createElement('select'),as2=document.createElement('select'),ps=document.createElement('select'),rl=document.createElement('input');
        hs.innerHTML=S.teams.map(t=>'<option value="'+t.id+'">'+esc(t.name)+'</option>').join('');
        as2.innerHTML=S.teams.map(t=>'<option value="'+t.id+'">'+esc(t.name)+'</option>').join('');
        ps.innerHTML='<option value="">Terrain</option><option value="Carrefour">Carrefour</option><option value="Mercedes">Mercedes</option><option value="Boulogne">Boulogne</option>';
        hs.value=m.home_team_id;as2.value=m.away_team_id;ps.value=m.pitch||'';rl.value=m.round_label||'';rl.placeholder='Tour / phase (facultatif)';
        const save=document.createElement('button');save.textContent='Enregistrer';save.className='primary';
        const cancel=document.createElement('button');cancel.textContent='Annuler';
        editor.append(hs,as2,ps,rl,save,cancel);
        d.appendChild(editor);edit.disabled=true;
        cancel.onclick=()=>{editor.remove();edit.disabled=false};
        save.onclick=async()=>{
          if(hs.value===as2.value)return toast('Choisis deux équipes différentes');
          const changes=hs.value!==String(m.home_team_id)||as2.value!==String(m.away_team_id)||
            (ps.value||'')!==(m.pitch||'')||rl.value.trim()!==(m.round_label||'');
          if(!changes){editor.remove();edit.disabled=false;return;}
          if(!confirmKingMatchChange(current,'modifier',m))return;
          save.disabled=true;
          const payload={home_team_id:hs.value,away_team_id:as2.value,pitch:ps.value||null,round_label:rl.value.trim()||null};
          if(kingCircuitStarted(current))payload.king_custom_match=true;
          const {error}=await sb.from('matches').update(payload).eq('id',m.id);
          if(error){save.disabled=false;return toast(error.message)}
          await loadTournament();renderAll();toast('Match modifié ✅');
        };
      };

      del.onclick=async()=>{
        const goalCount=S.goals.filter(g=>g.match_id===m.id).length;
        const msg=goalCount?'Supprimer ce match ? Les '+goalCount+' but(s) liés seront aussi supprimés.':'Supprimer ce match ?';
        if(kingCircuitStarted(current)){
          if(!confirmKingMatchChange(current,'supprimer',m))return;
        }else if(!confirm(msg))return;
        del.disabled=true;
        const {error}=await sb.rpc('admin_delete_tournament_match_v1',{p_match_id:m.id});
        del.disabled=false;
        if(error)return toast(error.message);
        await loadTournament();renderAll();toast('Match supprimé ✅');
      };
    }

    const form=document.createElement('div');form.className='grid g3';
    const team=document.createElement('select'),sc=document.createElement('select'),as=document.createElement('select');
    team.innerHTML='<option value="'+home.id+'">'+esc(home.name)+'</option><option value="'+away.id+'">'+esc(away.name)+'</option>';
    const savedTeam=S.goalTeamSelections[m.id];
    if(savedTeam===home.id||savedTeam===away.id)team.value=savedTeam;
    function fill(){
      S.goalTeamSelections[m.id]=team.value;
      const ids=matchTeamPlayerIds(m.id,team.value);
      sc.innerHTML='<option value="">Buteur</option>'+ids.map(id=>'<option value="'+id+'">'+esc(playerDisplayName(p(id))||'')+'</option>').join('');
      as.innerHTML='<option value="">Sans passe</option>'+ids.map(id=>'<option value="'+id+'">'+esc(playerDisplayName(p(id))||'')+'</option>').join('');
    }
    fill();team.onchange=fill;form.append(team,sc,as);
    const b=document.createElement('button');b.textContent='+ But';b.className='primary';
    b.onclick=async()=>{
      if(!sc.value)return toast('Choisis le buteur');
      if(as.value===sc.value)return toast('Buteur et passeur différents');
      const selectedTeam=team.value;S.goalTeamSelections[m.id]=selectedTeam;b.disabled=true;
      const {error}=await sb.from('goals').insert({match_id:m.id,team_id:selectedTeam,scorer_player_id:sc.value,assister_player_id:as.value||null});
      b.disabled=false;if(error)return toast(error.message);
      sc.value='';as.value='';await loadTournament();renderAll();toast('But ajouté ✅');
    };
    if(canEditCurrentMatches())d.append(form,b);

    const hist=document.createElement('div');hist.style.marginTop='8px';
    S.goals.filter(g=>g.match_id===m.id).forEach(g=>{
      const r=document.createElement('div');r.className='row small';
      r.innerHTML='<span style="flex:1">⚽ '+(g.is_own_goal?'CSC · ':'')+esc(p(g.scorer_player_id)?.name||'?')+(g.assister_player_id?' ← '+esc(p(g.assister_player_id)?.name||''):'')+'</span>';

      // Le Super Admin peut corriger un but déjà enregistré, même après la fin du tournoi.
      // Les autres rôles gardent uniquement leurs droits de saisie habituels.
      if(S.isSuperAdmin){
        const edit=document.createElement('button');edit.type='button';edit.textContent='✏️ Modifier';edit.className='ghost';
        edit.onclick=()=>{
          const responsibleTeamId=g.is_own_goal?(String(g.team_id)===String(m.home_team_id)?m.away_team_id:m.home_team_id):g.team_id;
          const playerIds=[...new Set([...(matchTeamPlayerIds(m.id,responsibleTeamId)||[]),g.scorer_player_id,...(g.is_own_goal?[]:[g.assister_player_id])].filter(Boolean))];
          const options=(selected,placeholder)=>'<option value="">'+esc(placeholder)+'</option>'+playerIds.map(id=>'<option value="'+esc(id)+'"'+(String(id)===String(selected)?' selected':'')+'>'+esc(playerDisplayName(p(id))||'Joueur')+'</option>').join('');
          const editor=document.createElement('div');editor.className='card';editor.style.cssText='margin-top:8px;padding:10px';
          editor.innerHTML='<div class="muted" style="margin-bottom:8px"><b>'+(g.is_own_goal?'Corriger le responsable du CSC':'Modifier ce but')+'</b></div><label class="form-field"><span>'+(g.is_own_goal?'Joueur responsable':'Buteur')+'</span><select class="sa-goal-scorer">'+options(g.scorer_player_id,g.is_own_goal?'Choisir le responsable':'Choisir le buteur')+'</select></label>'+(g.is_own_goal?'<div class="small muted">CSC · Aucune passe décisive</div>':'<label class="form-field"><span>Passeur</span><select class="sa-goal-assister">'+options(g.assister_player_id,'Sans passe')+'</select></label>')+'<div class="row" style="gap:8px;margin-top:8px"><button type="button" class="primary sa-goal-save">Enregistrer</button><button type="button" class="ghost sa-goal-cancel">Annuler</button></div><div class="small muted sa-goal-error"></div>';
          r.after(editor);edit.disabled=true;
          editor.querySelector('.sa-goal-cancel').onclick=()=>{editor.remove();edit.disabled=false};
          editor.querySelector('.sa-goal-save').onclick=async()=>{
            const scorer=editor.querySelector('.sa-goal-scorer').value;
            const assister=g.is_own_goal?'':editor.querySelector('.sa-goal-assister').value;
            const errorBox=editor.querySelector('.sa-goal-error');
            if(!scorer){errorBox.textContent='Choisis le buteur.';return}
            if(assister&&assister===scorer){errorBox.textContent='Le buteur et le passeur doivent être différents.';return}
            const save=editor.querySelector('.sa-goal-save');save.disabled=true;
            const {error}=await sb.from('goals').update({scorer_player_id:scorer,assister_player_id:g.is_own_goal?null:(assister||null),is_own_goal:!!g.is_own_goal}).eq('id',g.id);
            if(error){errorBox.textContent=error.message;save.disabled=false;return}
            await loadTournament();renderAll();toast('Buteur / passeur modifié ✅');
          };
        };
        r.appendChild(edit);
      }
      const x=document.createElement('button');x.textContent='Annuler';

      x.onclick=async()=>{if(!confirm('Annuler ce but ?'))return;const {error}=await sb.from('goals').delete().eq('id',g.id);if(error)return toast(error.message);await loadTournament();renderAll();toast('But annulé')};
      if(canEditCurrentMatches()||S.isSuperAdmin)r.appendChild(x);hist.appendChild(r);
    });
    d.appendChild(hist);box.appendChild(d);
  });
  if(!current){
    box.innerHTML='<div class="card"><p class="muted">Choisis d’abord un tournoi ou un Swé de Ligue ci-dessus.</p></div>';
  }else if(!S.matches.length){
    box.innerHTML='<div class="card"><p class="muted">Aucun match n’est encore créé pour cette compétition. Dès que l’administrateur crée les matchs, ils apparaîtront ici pour la saisie des scores.</p></div>';
  }
}

function kingCircuitStarted(t){
  return !!t&&t.format==='king_of_pitch'&&t.rotation_mode==='king_of_pitch'&&!!t.rotation_state?.initialized;
}
function confirmKingMatchChange(t,action,match){
  if(!kingCircuitStarted(t))return true;
  const deleting=action==='supprimer';
  const body=deleting?
    'Cette suppression peut supprimer les buts liés et modifier la rotation des équipes ainsi que le classement.':
    'Une rencontre créée ou modifiée pendant le circuit devient un match personnalisé : une victoire rapporte 3 points, même sur Carrefour (au lieu de 4 pour un match officiel non modifié après le premier match).';
  const rotation=match?.rotation_generated?
    '\n\nAttention : cette rencontre participe au circuit automatique. Modifier ses équipes ou la supprimer peut perturber les rotations suivantes.':'';
  return confirm('⚠️ Roi du terrain déjà lancé\n\n'+body+rotation+'\n\nConfirmer la modification ?');
}

$('#addMatch').onclick=async()=>{
  if(isCoorg()&&!hasTemporaryAdmin()&&!S.myPermissions.can_enter_scores)return toast('Tu n’es pas autorisé à saisir les scores.');
  const t=currentTour(),home=$('#homeTeam').value,away=$('#awayTeam').value,pitch=$('#pitch').value;
  if(t?.format==='swe_crown')return toast('Utilise la préparation du circuit Roi du terrain.');
  if(t?.format==='king_of_pitch'&&!t.rotation_state?.initialized&&S.teams.length>=3&&S.teams.length<=7)return toast('Utilise « Préparer le premier tour » pour choisir les premières rencontres.');
  if(!t||!home||!away||home===away)return toast('Choisis deux équipes différentes');
  if(kingCircuitStarted(t)){
    if(!pitch)return toast('Choisis le terrain pour cette rencontre personnalisée.');
    if(!confirmKingMatchChange(t,'créer'))return;
  }
  if(t.format==='league'&&!pitch)return toast('Pour un match de Ligue, indique obligatoirement le terrain.');
  const {error}=await sb.from('matches').insert({tournament_id:t.id,home_team_id:home,away_team_id:away,match_order:kingCircuitStarted(t)?Math.max(9999,...S.matches.map(m=>Number(m.match_order)||0))+1:Math.max(0,...S.matches.map(m=>Number(m.match_order)||0))+1,pitch:pitch||null,round_label:$('#roundLabel').value.trim()||null,...(kingCircuitStarted(t)?{king_custom_match:true}:{})});
  if(error)toast(error.message);else{ $('#pitch').value='';$('#roundLabel').value='';await loadTournament();renderMatches();document.dispatchEvent(new Event('swe:rendered'));toast('Match créé ✅'); }
};
$('#roundRobin').onclick=async()=>{const t=currentTour();if(t?.format==='swe_crown')return toast('Les matchs sont générés automatiquement par le Roi du terrain.');if(t?.format==='king_of_pitch'&&(t.rotation_state?.initialized||S.teams.length>=3&&S.teams.length<=7))return toast('Utilise la préparation du premier tour, puis termine les matchs en cours. Termine les matchs en cours pour créer la suite automatiquement.');if(!t||S.teams.length<2)return toast('Crée les équipes d’abord');if(t.format==='league')return toast('En Ligue, crée les matchs un par un afin d’indiquer le terrain de chaque match.');const existing=new Set(S.matches.map(m=>[m.home_team_id,m.away_team_id].sort().join('|'))),rows=[];let n=S.matches.length+1;for(let i=0;i<S.teams.length;i++)for(let j=i+1;j<S.teams.length;j++){const key=[S.teams[i].id,S.teams[j].id].sort().join('|');if(!existing.has(key))rows.push({tournament_id:t.id,home_team_id:S.teams[i].id,away_team_id:S.teams[j].id,match_order:n++})}if(!rows.length)return toast('Tous les matchs existent déjà');const {error}=await sb.from('matches').insert(rows);error?toast(error.message):toast(rows.length+' matchs générés')};


function setupIce70(){
 const box=$('#thirdHalfLeagueCreate'),list=$('#items70');
 function add(name=''){
  const existing=[...list.children].find(r=>name&&r.firstChild.value===name);
  if(existing){existing.children[1].stepUp();return}
  if(list.children.length>=30)return toast('30 articles maximum');
  const row=document.createElement('div');
  row.innerHTML='<input aria-label="Article" placeholder="Nom de l’article" maxlength="60" required><input aria-label="Nombre de joueurs" type="number" value="1" min="1" max="100" required><button type="button" aria-label="Retirer cet article">×</button>';
  row.firstChild.value=name;row.lastChild.onclick=()=>row.remove();list.append(row);
  if(!name)row.firstChild.focus();
 }
 for(const [category,items] of [['🥤 Softs',['Eau','Jus','Sodas']],['🍍 À grignoter',['Chips','Fruits','Citron']],['🧊 Matériel',['Glacière','Glaçons','Gobelets','Sacs poubelle']]]){
  const line=document.createElement('section'),title=document.createElement('b');title.textContent=category;line.append(title);
  for(const name of items){const b=document.createElement('button');b.type='button';b.textContent='+ '+name;b.onclick=()=>add(name);line.append(b)}
  $('#choices70').append(line)
 }
 $('#other70').onclick=()=>add();
 $('#active70').onchange=()=>$('#form70').hidden=!$('#active70').checked;
}
setupIce70();
function icePlan70(){
 if(!$('#active70').checked||$('#thirdHalfLeagueCreate').classList.contains('hidden'))return null;
 const items=Object.create(null),url=$('#url70').value.trim(),cents=Math.round(Number($('#amount70').value)*100);
 for(const row of $('#items70').children){
  const [field,qty]=row.children,name=field.value.trim();
  if(!name||!qty.checkValidity()||Object.keys(items).some(k=>k.toLowerCase()===name.toLowerCase()))throw Error('Vérifie les articles et les quantités. Chaque article doit apparaître une seule fois.');
  items[name]=qty.valueAsNumber;
 }
 if((url||$('#amount70').value)&&(!/^https:\/\//.test(url)||!$('#url70').checkValidity()||!$('#amount70').checkValidity()||!cents))throw Error('Indique le montant et le lien HTTPS du virement.');
 if(!url&&!Object.keys(items).length)throw Error('Ajoute un article ou un virement pour la glacière.');
 return {items,url,cents}
}
function resetIce70(){
 $('#active70').checked=false;$('#form70').hidden=true;$('#items70').replaceChildren();$('#url70').value=$('#amount70').value='';
}
function mountIce70(host,t,token,sel,client){
 let stamp=0;
 async function load(item=null,take=null){
  const pid=sel?.value||null,seq=++stamp;
  host.inert=true;
  try{
   const {data,error}=await client.rpc('league_ice70',{tid70:t.id,token70:token,pid70:pid,item70:item,take70:take});
   if(!host.isConnected||seq!==stamp)return;
   if(error)throw error;
   host.replaceChildren();host.hidden=!data;if(!data)return;
   const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;host.append(el);return el};
   node('h3','🧊 3ᵉ mitan · La glacière');
   node('p',!sel?'Qui apporte quoi ?':!pid?'Choisis ton nom après ton inscription pour participer.':'Choisis ce que tu apportes. Tu peux aussi annuler ton choix.');
   for(const [name,max] of Object.entries(data.items)){
    const claims=data.claims.filter(c=>c.item===name),mine=claims.some(c=>c.mine),left=max-claims.length;
    const b=node(sel?'button':'b',name+' · '+(mine?'Je l’apporte ✓ · Annuler':left>0?left+' restant'+(left>1?'s':''):'Complet'));
    if(sel){b.type='button';b.disabled=!pid||(!mine&&left<=0)||t.status==='finished';b.onclick=()=>load(name,!mine)}
    if(claims.length)node('small',claims.map(c=>c.name).join(' · '));
   }
   if(data.url&&/^https:\/\//.test(data.url)){
    const a=node('a','Virement facultatif · '+(data.cents/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'}));a.href=data.url;a.target='_blank';a.rel='noopener noreferrer';
   }
   node('button','Actualiser').onclick=()=>load();
  }catch(e){if(seq===stamp){host.hidden=false;host.textContent=e.message||'Glacière indisponible';const b=document.createElement('button');b.textContent='Actualiser';b.onclick=()=>load();host.append(b)}}
  finally{if(seq===stamp)host.inert=false}
 }
 sel?.addEventListener('change',()=>load());load();
}
let leagueScreen69='list';
function leaguePage69(page,push=true){
 const root=$('#view-league'),nav=$('#leagueNav69');
 const chosen=S.leagues.find(x=>x.id===S.activeLeague);
 const admin=hasAdminOps(),canCreate=admin||(isCoorg()&&S.myPermissions.can_create_tournaments);
 const pages=[['list','Mes ligues',['league64','leagueList69']]];
 if(S.workspaceFeatures.league_enabled){
  if(chosen){
   if(canCreate&&chosen.status!=='finished')pages.push(['create','Créer un SWÉ de ligue',['leagueSessionCard']]);
   pages.push(['days','Mes SWÉ',['days69']],['ranking','Classement',['board66','stats69']]);
   if(currentTour()?.league_id===chosen.id){
    if(admin)pages.push(['players','Inscrits et tirage',['leagueAdminRegistrationCard']]);
    if(admin||(isCoorg()&&S.myPermissions.can_enter_scores))pages.push(['score','Résultat',['leagueScoringCard']]);
   }
   pages.push(['prizes','Lots',['leaguePrizesCard']]);
  }
  if(admin)pages.push(['new','Nouvelle ligue',['leagueCreateCard']]);
 }
 const selected=pages.find(x=>x[0]===page)||pages[0];
 leagueScreen69=selected[0];
 for(const el of root.children)if(el!==nav)el.classList.toggle('off69',!selected[2].includes(el.id));
 nav.replaceChildren();
 for(const [id,title] of pages){
  const btn=document.createElement('button');btn.type='button';btn.textContent=title;btn.dataset.screen=id;
  if(id===leagueScreen69)btn.setAttribute('aria-current','page');
  btn.onclick=()=>leaguePage69(id);
  nav.append(btn);
 }
 if(push){
  if(history.state?.league69!==leagueScreen69){
   history.replaceState({...history.state,league69:root.dataset.screen||'list',wid69:S.workspace.id},'');
   history.pushState({...history.state,league69:leagueScreen69,wid69:S.workspace.id},'');
  }
  window.scrollTo(0,0);
 }
 root.dataset.screen=leagueScreen69;
}
window.addEventListener('popstate',e=>{
 if($('#view-league')?.classList.contains('active')&&e.state?.wid69===S.workspace?.id)leaguePage69(e.state.league69,false);
});
document.addEventListener('swe:page-view',()=>{if(!$('#view-league')?.classList.contains('active'))leagueScreen69='list'});
let leagueVersion66=0;
function table66(rows){
 if(!rows.length)return '<p class="muted">Le classement apparaîtra dès le premier score validé.</p>';
 let rank=0;
 return '<div class="line66"><span>Rang · Joueur</span><b>J</b><b>V</b><b>N</b><b>D</b></div>'+rows.map((r,i)=>{
  if(!i||r.v!==rows[i-1].v)rank=i+1;
  return '<div class="line66"><span>'+rank+' · '+esc(r.player_name)+'</span><b>'+(r.v+r.n+r.d)+'</b><b>'+r.v+'</b><b>'+r.n+'</b><b>'+r.d+'</b></div>';
 }).join('');
}
async function renderLeague(){
  const version=++leagueVersion66;
  leaguePage69(leagueScreen69,false);
  $('#stand66').textContent='';
  const disabled=$('#leagueFeatureDisabled'),createCard=$('#leagueCreateCard');
  if(!disabled||!createCard)return;
  const enabled=!!S.workspaceFeatures.league_enabled;
  disabled.classList.toggle('hidden',enabled);
  const canCreate=hasAdminOps()||(isCoorg()&&S.myPermissions.can_create_tournaments);
  createCard.classList.toggle('hidden',!enabled||!hasAdminOps());
  $('#leagueSessionCard')?.classList.toggle('hidden',!enabled||!canCreate);
  $('#leagueAdminRegistrationCard')?.classList.toggle('hidden',!enabled||!hasAdminOps());
  const canScoreLeague=hasAdminOps()||(isCoorg()&&S.myPermissions.can_enter_scores);
  $('#leagueScoringCard')?.classList.toggle('hidden',!enabled||!canScoreLeague);
  document.querySelectorAll('#view-league .card').forEach(c=>{if(c!==disabled)c.style.opacity=enabled?'':'0.55'});
  if(!enabled)return;

  if($('#leagueStart')&&!$('#leagueStart').value)$('#leagueStart').value=today();
  if($('#leagueSessionDate')&&!$('#leagueSessionDate').value){$('#leagueSessionDate').value=today();if($('#leagueSessionRegistrationDeadline')&&!$('#leagueSessionRegistrationDeadline').value)$('#leagueSessionRegistrationDeadline').value=defaultRegistrationDeadlineLocal($('#leagueSessionDate').value);}

  const leagueSessionSelect=$('#leagueSessionLeague');
  const leagueSessionForm=$('#leagueSessionForm');
  const noLeague=$('#noLeagueForSession');
  const activeLeagues=S.leagues.filter(l=>l.status!=='finished');
  if(leagueSessionSelect){
    const keep=S.activeLeague||leagueSessionSelect.value||'';
    leagueSessionSelect.innerHTML='<option value="">Choisir une Ligue</option>'+activeLeagues.map(l=>'<option value="'+l.id+'">'+esc(l.name)+'</option>').join('');
    if(activeLeagues.some(l=>l.id===keep))leagueSessionSelect.value=keep;
    leagueSessionSelect.onchange=()=>{if(leagueSessionSelect.value){S.activeLeague=leagueSessionSelect.value;renderLeague();}};
  }
  if(!activeLeagues.length){
    if(leagueSessionForm)leagueSessionForm.classList.add('hidden');
    if(noLeague){
      noLeague.classList.remove('hidden');
      noLeague.innerHTML=hasAdminOps()
        ? '<b>ℹ️ Aucune Ligue disponible.</b><div style="margin-top:5px">Crée d’abord une Ligue dans la section « Créer une Ligue » avant de pouvoir créer un Swé de Ligue.</div>'
        : '<b>ℹ️ Aucune Ligue disponible.</b><div style="margin-top:5px">Demande à l’administrateur de créer une Ligue avant de pouvoir créer un Swé de Ligue.</div>';
    }
  }else{
    if(leagueSessionForm)leagueSessionForm.classList.remove('hidden');
    if(noLeague)noLeague.classList.add('hidden');
  }

  const list=$('#leagueList');list.innerHTML='';
  if(!S.leagues.length)list.innerHTML='<p class="muted">Aucune Ligue créée pour le moment.</p>';
  S.leagues.forEach(l=>{
    const d=document.createElement('div');d.className='player';d.style.marginBottom='10px';
    d.innerHTML='<div class="row"><span style="flex:1"><b>'+esc(l.name)+'</b><div class="muted">'+l.starts_on+(l.ends_on?' → '+l.ends_on:'')+' • '+(l.status==='finished'?'Terminée':'Active')+'</div><div class="muted" style="margin-top:4px">👥 Tous les membres actifs du groupe peuvent participer. L’inscription se fait uniquement à chaque Swé de Ligue.</div></span></div>';
    const row=document.createElement('div');row.className='row';row.style.marginTop='8px';
    const open=document.createElement('button');open.textContent=l.id===S.activeLeague?'Ligue sélectionnée':'Ouvrir';open.className=l.id===S.activeLeague?'green':'';
    open.textContent=l.id===S.activeLeague?'Voir les SWÉ':'Ouvrir';open.onclick=()=>{S.activeLeague=l.id;renderLeague();leaguePage69('days')};
    if(canCreate&&l.status!=='finished'){
      const start=document.createElement('button');start.textContent='+ Créer un SWÉ de ligue';start.className='start66';
      start.onclick=()=>{S.activeLeague=l.id;renderLeague();leaguePage69('create')};
      row.append(start);
    }
    row.appendChild(open);
    if(hasAdminOps()&&l.status!=='finished'){
      const finish=document.createElement('button');finish.textContent='Terminer';finish.className='danger';
      finish.onclick=async()=>{if(!confirm('Terminer cette Ligue ? Les inscriptions seront fermées.'))return;const {error}=await sb.rpc('finish_league',{p_league_id:l.id});if(error)return toast(error.message);await loadAll();setView('league');};
      row.appendChild(finish);
    }
    if(isAdmin()){
      const del=document.createElement('button');del.textContent='🗑️ Supprimer la Ligue';del.className='danger';
      del.onclick=async()=>{
        const warning='⚠️ ATTENTION — SUPPRESSION IRRÉVERSIBLE\n\nLa Ligue « '+(l.name||'Sans nom')+' » va être supprimée définitivement.\n\nCela supprimera également tous les Swés rattachés à cette Ligue et leurs données associées (inscriptions, équipes, matchs, scores, buts et passes).\n\nCette action ne peut pas être annulée.\n\nConfirmer la suppression ?';
        if(!confirm(warning))return;
        del.disabled=true;del.textContent='Suppression…';
        const {error}=await sb.rpc('delete_league_admin',{p_league_id:l.id});
        if(error){del.disabled=false;del.textContent='🗑️ Supprimer la Ligue';return toast(error.message);}
        if(S.activeLeague===l.id)S.activeLeague=null;
        if(S.activeTour&&S.tournaments.find(t=>t.id===S.activeTour)?.league_id===l.id)S.activeTour=null;
        await loadAll();
        setView('league');
        toast('Ligue supprimée définitivement ✅');
      };
      row.appendChild(del);
    }
    d.appendChild(row);list.appendChild(d);
  });

  const league=S.leagues.find(l=>l.id===S.activeLeague)||null;
  const info=$('#activeLeagueInfo'),shareBox=$('#leagueRegistrationShare');
  if(!league){
    info.innerHTML='<p class="muted">Sélectionne ou crée une Ligue.</p>';shareBox.innerHTML='';
    $('#leaguePrizesCard')?.classList.add('hidden');
    $('#leagueDays').innerHTML='<p class="muted">Aucun Swé de Ligue.</p>';
    $('#leagueScorers').innerHTML='<p class="muted">Aucune donnée.</p>';
    $('#leagueAssists').innerHTML='<p class="muted">Aucune donnée.</p>';
    if($('#generateLeagueTeams'))$('#generateLeagueTeams').disabled=true;
    if($('#leagueAdminSessionTools'))$('#leagueAdminSessionTools').classList.add('hidden');
    if($('#leagueAdminNoSession'))$('#leagueAdminNoSession').classList.remove('hidden');
    if($('#leagueScoringBody'))$('#leagueScoringBody').innerHTML='<p class="muted">Sélectionne une Ligue puis un Swé pour saisir son résultat.</p>';
    return;
  }
  info.innerHTML='<div class="player"><b>'+esc(league.name)+'</b><div class="muted">📅 Du '+esc(league.starts_on)+(league.ends_on?' au '+esc(league.ends_on):' • sans date de fin')+'</div><div class="muted" style="margin-top:5px"><b>👥 Tous les membres actifs du groupe sont éligibles à cette Ligue.</b></div></div>'+
    '<div class="readonly-note" style="margin-top:8px"><b>Fonctionnement :</b> aucune inscription à la Ligue n’est nécessaire. Un joueur s’inscrit uniquement au <b>Swé de Ligue</b> auquel il souhaite participer.</div>';

  const prizeCard=$('#leaguePrizesCard'),prizeToggle=$('#leaguePrizesEnabled'),prizeFields=$('#leaguePrizeFields'),prizeReadonly=$('#leaguePrizeReadonly');
  if(prizeCard){
    prizeCard.classList.toggle('hidden',!league);
    const canPrizeAdmin=hasAdminOps();
    if(prizeToggle){
      prizeToggle.checked=!!league.prizes_enabled;
      prizeToggle.disabled=!canPrizeAdmin;
    }
    if(prizeFields)prizeFields.classList.toggle('hidden',!league.prizes_enabled||!canPrizeAdmin);
    if($('#leaguePrizeFirst'))$('#leaguePrizeFirst').value=league.prize_first||'';
    if($('#leaguePrizeSecond'))$('#leaguePrizeSecond').value=league.prize_second||'';
    if($('#leaguePrizeThird'))$('#leaguePrizeThird').value=league.prize_third||'';
    if(prizeReadonly){
      prizeReadonly.innerHTML=league.prizes_enabled
        ? '🥇 '+esc(league.prize_first||'Lot à définir ultérieurement')+'<br>🥈 '+esc(league.prize_second||'Lot à définir ultérieurement')+'<br>🥉 '+esc(league.prize_third||'Lot à définir ultérieurement')
        : 'Aucun lot annoncé pour cette Ligue.';
    }
    if(prizeToggle&&canPrizeAdmin){
      prizeToggle.onchange=()=>{
        if(prizeFields)prizeFields.classList.toggle('hidden',!prizeToggle.checked);
      };
    }
  }
  shareBox.textContent='Retrouve les joueurs déjà classés dans la sélection du prochain SWÉ.';
  const [results,history76,counts81]=await Promise.all(['league_table66','league_results76','league_counts81'].map(fn=>sb.rpc(fn,{lid:league.id})));
  if(version!==leagueVersion66)return;
  const previous66=new Set((results.data||[]).map(r=>r.pid));
  $('#stand66').innerHTML=results.error?'Classement momentanément indisponible.':table66(results.data);
  const leagueTours=S.tournaments.filter(t=>t.format==='league'&&t.league_id===league.id).sort((a,b)=>String(b.tournament_date).localeCompare(String(a.tournament_date)));
  const box=$('#leagueDays');box.innerHTML='';
  if(!leagueTours.length){
    const create=canCreate&&league.status!=='finished';
    box.innerHTML='<section class="kick71"><small>'+esc(league.name)+'</small><h2>'+(create?'Lance ton premier <em>SWÉ de ligue</em>':league.status==='finished'?'Ligue terminée':'Le premier match se prépare')+'</h2><p>'+(create?'Choisis un terrain et une date, puis invite ton groupe. Chaque victoire comptera au classement individuel.':league.status==='finished'?'Aucun match enregistré dans cette ligue.':'Les rencontres apparaîtront ici dès leur création.')+'</p>'+(create?'<button type="button">Créer mon premier SWÉ de ligue →</button>':'')+'</section>';
    if(create)box.querySelector('button').onclick=()=>{S.activeLeague=league.id;$('#leagueSessionLeague').value=league.id;leaguePage69('create')};
  }
  const scores76=new Map((history76.data||[]).map(r=>[r.tid,r.score]));
  const archive=document.createElement('section');
  archive.className='archive76';
  const ended=t=>t.status==='finished'||scores76.has(t.id);
  const total76=leagueTours.filter(ended).length;
  archive.innerHTML='<header><div><small>ARCHIVES</small><h2>Matchs de ligue terminés</h2></div><b>'+total76+' match'+(total76>1?'s':'')+'</b></header>';
  if(history76.error)archive.append('Scores momentanément indisponibles.');
  else if(!total76)archive.append('Les résultats apparaîtront ici après le premier match.');
  leagueTours.forEach(t=>{
    const done=ended(t);
    const d=document.createElement('div');d.className='player';
    const pitchLabels=(t.reserved_pitch_ids||[]).map(id=>pitchName(id)).filter(Boolean);
    d.innerHTML='<div class="row"><span style="flex:1"><b>'+esc(t.name||('Swé Ligue '+t.tournament_date))+'</b><div class="muted">'+new Date(t.tournament_date+'T12:00:00').toLocaleDateString('fr-FR')+' • '+(done?'Terminé':'À jouer')+'</div>'+
      '<div class="muted" style="margin-top:3px">📍 '+esc(pitchLabels.length?(complexLabel(t.complex_id)+' • '+pitchLabels.join(', ')):(t.venue||'Terrain non renseigné'))+(t.start_time?' • 🕘 '+esc(String(t.start_time).slice(0,5)):'')+' • 💶 '+(Number(t.entry_fee_cents||0)/100).toLocaleString('fr-FR')+' €</div>'+
      (t.reservation_reference?'<div class="muted">Réservation : '+esc(t.reservation_reference)+'</div>':'')+
      (!done&&!t.expired81&&t.registration_deadline?'<div data-registration-deadline="'+esc(t.registration_deadline)+'" style="margin-top:6px"></div><div class="muted">Fin des inscriptions : '+new Date(t.registration_deadline).toLocaleString('fr-FR',{timeZone:'America/Martinique',dateStyle:'short',timeStyle:'short'})+'</div>':'')+
      '</span></div>';
    if(done&&scores76.get(t.id)){
      const score=document.createElement('strong');score.textContent=scores76.get(t.id);d.append(score);
    }
    const row=document.createElement('div');row.className='row';row.style.marginTop='8px';row.style.flexWrap='wrap';
    const open=document.createElement('button');open.textContent=done?'Voir les résultats':t.id===S.activeTour?'Swé sélectionné':'Ouvrir';open.onclick=async()=>{S.activeTour=t.id;await loadTournament();renderAll();leaguePage69(!done&&hasAdminOps()?'players':'score');toast('Swé de Ligue sélectionné')};row.appendChild(open);
    if(done)open.onclick=async()=>{
      open.disabled=true;
      try{
        S.activeTour=t.id;await loadTournament();
        if(currentTour()?.id!==t.id)return;
        const dialog=document.createElement('dialog');
        dialog.style.cssText='width:min(94vw,540px);max-height:85dvh;border:0;border-radius:20px;padding:22px;color:#0b2942;background:white';
        const add=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;dialog.append(el);return el};
        add('small','ARCHIVES · '+league.name);
        add('h2',t.name||'SWÉ de ligue');
        add('strong',scores76.get(t.id)||'Score non renseigné');
        for(const team of S.teams){
          add('h3',team.name);
          const names=S.teamPlayers.filter(a=>a.team_id===team.id).map(a=>S.players.find(p=>p.id===a.player_id)?.name).filter(Boolean);
          add('p',names.join(' · ')||'Composition non renseignée');
        }
        const goals=S.goals.filter(g=>S.matches.some(m=>m.id===g.match_id));
        if(goals.length){
          add('h3','Buteurs et passeurs');
          for(const goal of goals){
            const name=id=>S.players.find(p=>p.id===id)?.name;
            add('p',(name(goal.scorer_player_id)||'But')+(name(goal.assister_player_id)?' · Passe de '+name(goal.assister_player_id):''));
          }
        }
        add('button','Fermer').onclick=()=>dialog.close();
        dialog.onclose=()=>{dialog.remove();renderAll();leaguePage69('days')};
        document.body.append(dialog);dialog.showModal();
      }finally{open.disabled=false}
    };
    if(t.expired81){open.remove();const tag=document.createElement('strong');tag.textContent='Expiré · Effectif incomplet';tag.style.color='#964200';d.prepend(tag)}
    if(isAdmin()&&league.status!=='finished'){
      const copy=document.createElement('button');copy.textContent='Dupliquer';copy.onclick=()=>events81.copy(t,true);row.append(copy);
    }
    if(!done&&!t.expired81&&t.registration_open&&S.workspace?.public_token){
      const share=document.createElement('button');share.textContent='🔗 Lien de ce Swé';
      const url=registrationLink(t);
      share.onclick=async()=>{try{await navigator.clipboard.writeText(url);toast('Lien du Swé copié ✅')}catch(e){}};
      row.appendChild(share);
    }
    if(isAdmin()&&!done&&counts81.data?.[t.id]===false){
      const del=document.createElement('button');
      del.className='danger';
      del.textContent='🗑️ Supprimer le Swé';
      del.onclick=async()=>{
        const label=t.name||('Swé du '+t.tournament_date);
        const warning='⚠️ SUPPRESSION IRRÉVERSIBLE\n\nLe Swé « '+label+' » va être supprimé définitivement.\n\nCela supprimera aussi ses inscriptions, équipes, match(s), scores, buts et passes décisives rattachés à ce Swé.\n\nLes autres Swés et la Ligue ne seront pas supprimés.\n\nConfirmer la suppression ?';
        if(!confirm(warning))return;
        const typed=prompt('Pour confirmer, saisis exactement SUPPRIMER');
        if(typed!=='SUPPRIMER')return toast('Suppression annulée.');
        del.disabled=true;del.textContent='Suppression…';
        const {error}=await sb.rpc('delete_league_session_admin',{p_tournament_id:t.id});
        if(error){del.disabled=false;del.textContent='🗑️ Supprimer le Swé';return toast(error.message);}
        if(S.activeTour===t.id)S.activeTour=null;
        await loadAll();
        setView('league');
        toast('Swé supprimé définitivement ✅');
      };
      row.appendChild(del);
    }
    d.appendChild(row);(done?archive:box).appendChild(d);
  });

  box.append(archive);updateTournamentCountdowns();
  const current=currentTour();
  const gen=$('#generateLeagueTeams');
  const currentIsLeagueSession=!current?.expired81&&current?.format==='league'&&current?.league_id===league.id;
  if(gen){
    gen.disabled=!(currentIsLeagueSession&&hasAdminOps());
    gen.title=currentIsLeagueSession?'Créer 2 équipes avec les inscrits confirmés':'Sélectionne un Swé de cette Ligue';
  }

  if(hasAdminOps()){
    const tools=$('#leagueAdminSessionTools'),noSession=$('#leagueAdminNoSession');
    if(currentIsLeagueSession){
      tools?.classList.remove('hidden');noSession?.classList.add('hidden');

      const {data:registered,error:regError}=await sb.rpc('get_registered_players_for_tournament',{p_tournament_id:current.id});
      if(version!==leagueVersion66)return;
      const rows=regError?[]:(Array.isArray(registered)?registered:[]);
      const old70=$('#staff70'),staff=old70.cloneNode(false);staff.hidden=true;old70.replaceWith(staff);
      mountIce70(staff,current,null,null,sb);
      const presentRows=rows.filter(r=>r.present);
      const regIds=new Set(presentRows.map(r=>r.player_id));
      const available=S.players
        .filter(p=>p.active&&p.is_group_member!==false&&!regIds.has(p.id))
        .sort((a,b)=>a.name.localeCompare(b.name));

      const selectedSessionLabel=$('#leagueAdminSelectedSession');
      if(selectedSessionLabel)selectedSessionLabel.textContent=(current.name||('Swé du '+current.tournament_date))+' • '+current.tournament_date;
      const registeredTitle=$('#leagueRegisteredTitle');
      if(registeredTitle)registeredTitle.textContent='Inscrits à CE Swé uniquement — '+(current.name||('Swé du '+current.tournament_date));
      const manualSel=$('#leagueManualPlayerSelect');
      manualSel.replaceChildren();
      for(const known of [true,false]){
        const group=document.createElement('optgroup');group.label=known?'Déjà en ligue':'Autres membres actifs';
        for(const pl of available.filter(pl=>previous66.has(pl.id)===known)){
          group.append(new Option(pl.name+(pl.global_player_id?'':' · sans compte lié'),pl.id));
        }
        if(group.children.length)manualSel.append(group);
      }
      $('#all81').onclick=()=>{const linked=new Set(available.filter(p=>p.global_player_id).map(p=>p.id));for(const o of manualSel.options)o.selected=linked.has(o.value)};
      $('#veterans66').onclick=()=>{for(const o of manualSel.options)o.selected=previous66.has(o.value)};
      const action66=async(act,ids=null)=>{
        if(currentTour()?.id!==current.id||S.activeLeague!==league.id)return;
        const {data,error}=await sb.rpc('league_action66',{tid66:current.id,act,ids});
        if(error){toast(error.message);return}
        return data;
      };
      $('#invite66').onclick=async()=>{
        const ids=[...manualSel.selectedOptions].map(o=>o.value);
        if(!ids.length)return toast('Sélectionne au moins un membre.');
        if(!confirm('Inviter les membres sélectionnés à « '+current.name+' » ?'))return;
        const r=await action66('invite',ids);
        if(r)toast(r.sent+' invitation(s) envoyée(s) sur '+ids.length+'. Les doublons et comptes non liés sont exclus.');
      };
      $('#share66').onclick=async()=>{
        if(!confirm('Toute personne ayant le lien pourra voir les noms des inscrits et les équipes. Activer le partage ?'))return;
        const r=await action66('share');if(!r)return;
        const url=location.origin+'/tirage66.html#'+r.token;
        try{await navigator.clipboard.writeText(url);toast('Lien du tirage copié')}catch{prompt('Copie le lien du tirage',url)}
      };
      $('#stop66').onclick=async()=>{if(await action66('off'))toast('Lien public désactivé')};
      const locked=S.teams.length>0||current.status==='finished'||league.status==='finished';
      for(const id of ['leagueManualAddPlayer','invite66','generateLeagueTeams'])$('#'+id).disabled=locked;
      const count=$('#leagueRegisteredCount');
      const ready74=presentRows.filter(r=>r.registration_status==='confirmed').length,required74=2*(Number(current.team_size)||5);
      if(count)count.textContent=ready74+' confirmés · '+(presentRows.length-ready74)+' en attente';
      gen.disabled=locked||ready74<required74;
      gen.textContent=S.teams.length?'Équipes tirées':ready74<required74?'Tirage · '+ready74+' / '+required74:'Lancer le tirage au sort';
      clearTimeout(gen.refresh74);
      if(!locked&&ready74<required74)gen.refresh74=setTimeout(async function check(){
        if(version!==leagueVersion66||currentTour()?.id!==current.id)return;
        if(!document.hidden){
          const {data}=await sb.rpc('get_registered_players_for_tournament',{p_tournament_id:current.id});
          if(version!==leagueVersion66)return;
          if(data&&data.filter(r=>r.present&&r.registration_status==='confirmed').length!==ready74)return renderLeague();
        }
        gen.refresh74=setTimeout(check,15000);
      },15000);
      const list=$('#leagueRegisteredPlayersList');
      if(list){
        list.innerHTML=presentRows.length?presentRows.map((r,i)=>'<div class="player row"><b style="min-width:30px">'+(i+1)+'.</b><span style="flex:1">'+esc(r.player_name)+(r.is_group_member===false?' <span class="guest-badge">Invité</span>':'')+'</span><span class="guest-badge">'+(r.registration_status==='waitlist'?'En attente':r.is_substitute?'Remplaçant':'Confirmé')+'</span></div>').join(''):'<p class="muted">Aucun inscrit pour ce Swé.</p>';
      }

      const saved=$('#leagueSavedTeams');
      if(saved){
        if(S.teams.length){
          saved.innerHTML=S.teams.map(team=>{
            const names=S.teamPlayers.filter(tp=>tp.team_id===team.id).map(tp=>S.players.find(p=>p.id===tp.player_id)?.name).filter(Boolean);
            return '<div class="team" style="margin-bottom:8px"><div class="row"><span style="width:18px;height:18px;border-radius:50%;background:'+esc(team.color||'#64748b')+';border:1px solid #cbd5e1"></span><b>'+esc(team.name)+'</b></div><div class="muted" style="margin-top:6px">'+(names.length?names.map(esc).join(' • '):'Aucun joueur')+'</div></div>';
          }).join('');
        }else saved.innerHTML='<p class="muted">Les équipes ne sont pas encore créées.</p>';
      }

      const createText=$('#leagueTeamsCreationText');
      if(createText)createText.textContent=S.teams.length
        ? 'Les équipes de ce Swé sont déjà enregistrées. Tu peux les consulter ci-dessous.'
        : 'Crée automatiquement 2 équipes à partir des joueurs confirmés inscrits à ce Swé.';
      if(gen){
        gen.classList.toggle('hidden',S.teams.length>0);
      }
    }else{
      tools?.classList.add('hidden');noSession?.classList.remove('hidden');
      if(noSession)noSession.textContent='Sélectionne un Swé de cette Ligue dans la liste ci-dessus pour gérer ses inscrits et ses équipes.';
    }
  }


  // V40.02 — Saisie du résultat directement depuis l'onglet Ligue.
  const scoringCard=$('#leagueScoringCard'),scoringBody=$('#leagueScoringBody'),scoringLabel=$('#leagueScoringSessionLabel');
  if(scoringCard)scoringCard.classList.toggle('hidden',!canScoreLeague);
  if(canScoreLeague&&scoringBody){
    const scoringTour=currentTour();
    const validSession=scoringTour?.format==='league'&&scoringTour?.league_id===league.id;
    if(!validSession){
      if(scoringLabel)scoringLabel.textContent='Sélectionne un Swé dans « Swés de la Ligue » pour saisir le résultat.';
      scoringBody.innerHTML='<p class="muted">Aucun Swé de cette Ligue n’est sélectionné.</p>';
    }else{
      if(scoringLabel)scoringLabel.textContent=(scoringTour.name||('Swé du '+scoringTour.tournament_date))+' • '+scoringTour.tournament_date;
      if(!S.teams.length){
        scoringBody.innerHTML='<div class="readonly-note"><b>Équipes non créées.</b><div style="margin-top:5px">Crée d’abord les 2 équipes de ce Swé. Le formulaire de résultat apparaîtra ensuite ici.</div></div>';
      }else if(!S.matches.length){
        scoringBody.innerHTML='<div class="readonly-note"><b>Match non créé.</b><div style="margin-top:5px">Le Swé possède ses équipes mais aucun match. Va dans l’onglet Matchs pour créer le match de Ligue.</div></div>';
      }else{
        const m=S.matches[0],home=tm(m.home_team_id),away=tm(m.away_team_id);
        if(!home||!away){
          scoringBody.innerHTML='<p class="muted">Impossible de charger les deux équipes de ce Swé.</p>';
        }else{
          const goals=S.goals.filter(g=>g.match_id===m.id);
          const playersForTeam=teamId=>teamPlayerIds(teamId).map(id=>p(id)).filter(Boolean);
          const goalRows=goals.map(g=>{
            const scorer=p(g.scorer_player_id),assister=g.assister_player_id?p(g.assister_player_id):null;
            return '<div class="player row" style="margin-top:6px"><span style="flex:1">⚽ <b>'+esc(scorer?.name||'?')+'</b>'+(assister?' <span class="muted">← passe : '+esc(assister.name)+'</span>':' <span class="muted">• sans passe</span>')+'</span><button type="button" class="danger leagueDeleteGoal" data-goal="'+g.id+'">Annuler</button></div>';
          }).join('')||'<p class="muted">Aucun buteur enregistré.</p>';

          scoringBody.innerHTML=
            '<div class="player" style="background:#eef8f2;border:1px solid #b7dfc4">'+
              '<div class="muted">'+(m.pitch?'📍 '+esc(m.pitch)+' • ':'')+'1 Swé = 1 match d’environ 60 min</div>'+
              '<div class="grid g2" style="margin-top:10px">'+
                '<label><span class="muted">'+esc(home.name)+'</span><input id="leagueHomeScore" type="number" min="0" required value="'+(m.status==='finished'?Number(m.home_score):'')+'"></label>'+
                '<label><span class="muted">'+esc(away.name)+'</span><input id="leagueAwayScore" type="number" min="0" required value="'+(m.status==='finished'?Number(m.away_score):'')+'"></label>'+
              '</div>'+
              '<button id="leagueSaveScore" class="primary" style="margin-top:10px">💾 Enregistrer le score</button>'+
            '</div>'+
            '<div class="player" style="margin-top:12px">'+
              '<b>Buteurs et passeurs · facultatif</b>'+
              '<div class="grid g3" style="margin-top:8px">'+
                '<select id="leagueGoalTeam"><option value="'+home.id+'">'+esc(home.name)+'</option><option value="'+away.id+'">'+esc(away.name)+'</option></select>'+
                '<select id="leagueGoalScorer"><option value="">Buteur</option></select>'+
                '<select id="leagueGoalAssist"><option value="">Sans passe décisive</option></select>'+
              '</div>'+
              '<button id="leagueAddGoal" class="primary" style="margin-top:10px">+ Ajouter le but</button>'+
            '</div>'+
            '<div style="margin-top:12px"><h3 style="margin-bottom:8px">Buteurs enregistrés sur ce Swé</h3>'+goalRows+'</div>';

          const verdict=document.createElement('p');
          const showResult=()=>{
            const a=$('#leagueHomeScore').valueAsNumber,b=$('#leagueAwayScore').valueAsNumber;
            verdict.textContent=Number.isInteger(a)&&Number.isInteger(b)?home.name+'  '+(a>b?'V':a===b?'N':'D')+'  ·  '+a+' – '+b+'  ·  '+(b>a?'V':a===b?'N':'D')+'  '+away.name:'Saisis le score';
          };
          $('#leagueHomeScore').oninput=$('#leagueAwayScore').oninput=showResult;
          $('#leagueSaveScore').before(verdict);
          if(m.status==='finished')showResult();else verdict.textContent='Match à jouer';
          const teamSel=$('#leagueGoalTeam'),scorerSel=$('#leagueGoalScorer'),assistSel=$('#leagueGoalAssist');
          const fillLeagueGoalPlayers=()=>{
            const roster=playersForTeam(teamSel.value);
            scorerSel.innerHTML='<option value="">Buteur</option>'+roster.map(pl=>'<option value="'+pl.id+'">'+esc(pl.name)+'</option>').join('');
            assistSel.innerHTML='<option value="">Sans passe décisive</option>'+roster.map(pl=>'<option value="'+pl.id+'">'+esc(pl.name)+'</option>').join('');
          };
          teamSel.onchange=fillLeagueGoalPlayers;fillLeagueGoalPlayers();

          $('#leagueSaveScore').onclick=async()=>{
            const hs=$('#leagueHomeScore').valueAsNumber,as=$('#leagueAwayScore').valueAsNumber;
            if(![hs,as].every(v=>Number.isSafeInteger(v)&&v>=0))return toast('Saisis deux scores entiers positifs ou nuls.');
            const b=$('#leagueSaveScore');b.disabled=true;
            const {error}=await sb.from('matches').update({home_score:hs,away_score:as,status:'finished',finished_at:new Date().toISOString()}).eq('id',m.id);
            b.disabled=false;if(error)return toast(error.message);
            await loadTournament();await renderLeague();toast('Résultat du Swé enregistré ✅');
          };

          $('#leagueAddGoal').onclick=async()=>{
            if(!scorerSel.value)return toast('Choisis le buteur.');
            if(assistSel.value===scorerSel.value)return toast('Le buteur et le passeur doivent être différents.');
            const b=$('#leagueAddGoal');b.disabled=true;
            const {error}=await sb.from('goals').insert({match_id:m.id,team_id:teamSel.value,scorer_player_id:scorerSel.value,assister_player_id:assistSel.value||null});
            b.disabled=false;if(error)return toast(error.message);
            await loadTournament();await renderLeague();toast('Buteur / passeur ajouté ✅');
          };

          scoringBody.querySelectorAll('.leagueDeleteGoal').forEach(btn=>{
            btn.onclick=async()=>{
              if(!confirm('Annuler ce but et sa passe décisive éventuelle ?'))return;
              btn.disabled=true;
              const {error}=await sb.from('goals').delete().eq('id',btn.dataset.goal);
              if(error){btn.disabled=false;return toast(error.message)}
              await loadTournament();await renderLeague();toast('But annulé.');
            };
          });
        }
      }
    }
  }

  const {data,error}=await sb.rpc('get_league_rankings',{p_league_id:league.id});
  if(version!==leagueVersion66)return;
  if(error){$('#leagueScorers').innerHTML='<p class="muted">'+esc(error.message)+'</p>';$('#leagueAssists').innerHTML='';return}
  let rows=Array.isArray(data)?data:[];
  let scor=rows.filter(x=>Number(x.goals)>0).sort((a,b)=>Number(b.goals)-Number(a.goals)||String(a.player_name).localeCompare(String(b.player_name)));
  let ass=rows.filter(x=>Number(x.assists)>0).sort((a,b)=>Number(b.assists)-Number(a.assists)||String(a.player_name).localeCompare(String(b.player_name)));
  scor=competitionRanks(scor,'goals');ass=competitionRanks(ass,'assists');
  $('#leagueScorers').innerHTML=scor.map(x=>'<div class="rank"><b>'+x.rank+'</b><span>'+esc(x.player_name)+'</span><b class="right">'+x.goals+' but'+(Number(x.goals)>1?'s':'')+'</b></div>').join('')||'<p class="muted">Aucun but pour le moment.</p>';
  $('#leagueAssists').innerHTML=ass.map(x=>'<div class="rank"><b>'+x.rank+'</b><span>'+esc(x.player_name)+'</span><b class="right">'+x.assists+' passe'+(Number(x.assists)>1?'s':'')+'</b></div>').join('')||'<p class="muted">Aucune passe pour le moment.</p>';
}

$('#createLeague').onclick=async()=>{
  if(!hasAdminOps())return toast('Seul l’administrateur peut créer une Ligue.');
  const name=$('#leagueName').value.trim(),start=$('#leagueStart').value,end=$('#leagueEnd').value||null;
  if(!name||!start)return toast('Indique le nom et la date de début.');
  const {data,error}=await sb.rpc('create_league',{p_workspace_id:S.workspace.id,p_name:name,p_starts_on:start,p_ends_on:end});
  if(error)return toast(error.message);
  S.activeLeague=data;$('#leagueName').value='';$('#leagueEnd').value='';
  await loadAll();setView('league');leaguePage69('list',false);toast('Ligue créée ✅');
};

$('#saveLeaguePrizes').onclick=async()=>{
  if(!hasAdminOps())return toast('Seul l’administrateur peut définir les lots.');
  const league=S.leagues.find(l=>l.id===S.activeLeague);
  if(!league)return toast('Sélectionne une Ligue.');
  const enabled=!!$('#leaguePrizesEnabled')?.checked;
  const {error}=await sb.rpc('set_league_prizes',{
    p_league_id:league.id,
    p_enabled:enabled,
    p_first:$('#leaguePrizeFirst')?.value.trim()||null,
    p_second:$('#leaguePrizeSecond')?.value.trim()||null,
    p_third:$('#leaguePrizeThird')?.value.trim()||null
  });
  if(error)return toast(error.message);
  await loadAll();setView('league');
  toast(enabled?'Lots du Top 3 enregistrés ✅':'Lots désactivés pour cette Ligue.');
};

$('#createLeagueSession').onclick=async()=>{
  if(!S.leagues.some(l=>l.status!=='finished'))return toast(hasAdminOps()?'Crée d’abord une Ligue.':'Demande à l’administrateur de créer une Ligue.');
  const leagueId=$('#leagueSessionLeague')?.value||'';
  const league=S.leagues.find(l=>l.id===leagueId&&l.status!=='finished');
  if(!league)return toast('Choisis la Ligue concernée.');
  const date=$('#leagueSessionDate').value;if(!date)return toast('Choisis la date du Swé.');
  const deadlineLocal=$('#leagueSessionRegistrationDeadline')?.value||'';
  const registrationDeadline=registrationDeadlineIso(deadlineLocal);
  if(!registrationDeadline)return toast('Indique la date et l’heure de fin des inscriptions.');
  const eventStart=new Date(date+'T'+($('#leagueSessionStartTime')?.value||'09:00')+':00-04:00').getTime();
  const deadlineMs=new Date(registrationDeadline).getTime();
  if(deadlineMs<=Date.now())return toast('La fin des inscriptions doit être dans le futur.');
  if(deadlineMs>=eventStart)return toast('La fin des inscriptions doit être avant le début du Swé.');
  const complexId=$('#leagueSessionComplex')?.value||'';
  const pitchId=$('#leagueSessionPitch')?.value||'';
  const startTime=$('#leagueSessionStartTime')?.value||'';
  const feeRaw=$('#leagueSessionEntryFee')?.value;
  if(!complexId)return toast('Choisis le complexe du Swé.');
  if(!pitchId)return toast('Choisis le terrain du Swé.');
  if(!startTime)return toast('Indique l’heure de réservation.');
  if(feeRaw===''||Number(feeRaw)<0)return toast('Indique le prix par participant.');
  let plan;try{plan=icePlan70()}catch(err){return toast(err.message)}
  const {data,error}=await sb.rpc('league_day70',{
    p_plan:plan,p_community:null,p_custom_venue_id:null,p_custom_venue_name:null,p_custom_venue_address:null,p_custom_venue_latitude:null,p_custom_venue_longitude:null,p_save_custom_venue:false,p_share_location:true,
    p_league_id:league.id,
    p_date:date,
    p_name:$('#leagueSessionName').value.trim()||null,
    p_max_players:2*Number($('#size66').value),
    p_complex_id:complexId,
    p_pitch_id:pitchId,
    p_start_time:startTime,
    p_entry_fee_cents:Math.round(Number(feeRaw)*100),
    p_reservation_reference:$('#leagueSessionReservationRef')?.value.trim()||null,
    p_cooler_suggested_cents:0,
    p_registration_deadline:registrationDeadline
  });
  if(error)return toast(error.message);
  resetIce70();S.activeLeague=league.id;S.activeTour=data;

  $('#leagueSessionName').value='';$('#leagueSessionReservationRef').value='';$('#leagueSessionRegistrationDeadline').value=defaultRegistrationDeadlineLocal($('#leagueSessionDate').value);
  await loadAll();setView('league');leaguePage69(hasAdminOps()?'players':'days');toast('Swé créé dans « '+league.name+' » ✅');
};

$('#leagueManualAddPlayer').onclick=async()=>{
  if(!hasAdminOps())return toast('Seul l’administrateur peut ajouter manuellement un inscrit.');
  const t=currentTour();
  const league=S.leagues.find(l=>l.id===S.activeLeague);
  if(!t||t.format!=='league'||!league||t.league_id!==league.id)return toast('Sélectionne un Swé de cette Ligue.');
  const sel=$('#leagueManualPlayerSelect');
  const ids=sel?[...sel.selectedOptions].map(o=>o.value).filter(Boolean):[];
  if(!ids.length)return toast('Sélectionne au moins une personne.');
  const b=$('#leagueManualAddPlayer');b.disabled=true;b.textContent='Ajout…';
  let added=0,waitlisted=0,failed=0;
  for(const pid of ids){
    const {data,error}=await sb.rpc('admin_add_registered_member_to_league_session',{p_tournament_id:t.id,p_player_id:pid});
    if(error)failed++; else {added++; if(data==='waitlist')waitlisted++;}
  }
  b.disabled=false;b.textContent='Ajouter la sélection';
  await loadTournament();await renderLeague();
  if(failed)return toast(added+' ajouté(s), '+failed+' échec(s).');
  toast(added+' personne'+(added>1?'s':'')+' ajoutée'+(added>1?'s':'')+(waitlisted?' • '+waitlisted+' remplaçant(s)':'')+' ✅');
};

$('#generateLeagueTeams').onclick=async()=>{
  const t=currentTour();if(!t||t.format!=='league')return toast('Ouvre une journée de Ligue.');
  if(!hasAdminOps())return toast('Seul l’administrateur peut créer les équipes depuis l’onglet Ligue.');
  if(S.teams.length)return toast('Les équipes de ce Swé sont déjà enregistrées.');
  if(!confirm('Tirer les deux équipes parmi les joueurs confirmés ? La liste d’attente reste active jusqu’à la clôture.'))return;
  const b=$('#generateLeagueTeams');b.disabled=true;b.textContent='Création…';
  const {data,error}=await sb.rpc('league_action66',{tid66:t.id,act:'draw'});
  b.disabled=false;b.textContent='Tirer les équipes au sort';
  if(error)return toast(error.message);
  await loadAll();setView('league');leaguePage69('score');
  $('#leagueGenerationInfo').textContent='2 équipes créées avec '+Number(data?.player_count||0)+' joueurs confirmés.';
  toast('Équipes de Ligue créées ✅');
};


async function rankingDataset(){
  const t=currentTour();
  if(S.rankMode==='day'){
    const ms=excludeUnplayedFixtures(S.matches||[],t?[t]:[]).filter(m=>m.competition_type!=='fast_conquest'||m.status==='finished'),ids=new Set(ms.map(m=>m.id));return {goals:(S.goals||[]).filter(g=>ids.has(g.match_id)),matches:ms,tournaments:t?[t]:[]};
  }
  const seasonId=selectedRankingSeason91()?.id||null;
  if(!seasonId)return {goals:[],matches:[],tournaments:[]};
  let tournaments=S.tournaments.filter(x=>x.season_id===seasonId&&x.format!=='league');
  tournaments=tournaments.filter(x=>x.status==='finished'||x.id===S.activeTour);
  const tids=tournaments.map(x=>x.id);
  if(!tids.length)return {goals:[],matches:[],tournaments:[]};
  const mr=await sb.from('matches').select('*').in('tournament_id',tids);
  if(mr.error)throw mr.error;
  const matches=excludeUnplayedFixtures(mr.data||[],tournaments).filter(m=>m.competition_type!=='fast_conquest'||m.status==='finished');
  const mids=matches.map(x=>x.id);
  if(!mids.length)return {goals:[],matches,tournaments};
  const gr=await sb.from('goals').select('*').in('match_id',mids);
  if(gr.error)throw gr.error;
  return {goals:gr.data||[],matches,tournaments};
}

function competitionRanks(arr,key){let prev=null,rank=0;return arr.map((x,i)=>{if(x[key]!==prev){rank=i+1;prev=x[key]}return {...x,rank}})}

function syncRankingSeason91(){
  const season=selectedRankingSeason91(),select=$('#rankingSeason91'),field=$('#rankSeasonField91');
  if(field)field.hidden=S.rankMode!=='season';
  if(select){
    const seasons=S.seasons||[];
    const signature=JSON.stringify(seasons.map(x=>[x.id,x.name,!!x.is_active]));
    if(select.dataset.seasons!==signature){
      select.replaceChildren();
      for(const item of seasons){
        const opt=document.createElement('option');opt.value=item.id;opt.textContent=(item.name||'Saison')+(item.is_active?' · En cours':'');select.appendChild(opt);
      }
      if(!seasons.length){const opt=document.createElement('option');opt.value='';opt.textContent='Aucune saison disponible';select.appendChild(opt);}
      select.dataset.seasons=signature;
    }
    select.value=season?.id||'';select.disabled=!seasons.length;
  }
  document.querySelectorAll('.rankMode').forEach(b=>{
    const active=b.dataset.mode===S.rankMode;b.classList.toggle('primary',active);b.setAttribute('aria-pressed',String(active));
  });
  $('#rankingTeamCard91')?.classList.toggle('hidden',S.rankMode!=='day');
  return season;
}
function rankingPlayerRow91(x,key){
  const goals=key==='g',value=x[key],today=goals?x.todayG:x.todayA,unit=goals?'but':'passe';
  return '<div class="rank '+(x.is_group_member===false?'guest-row':'')+'"><b>'+x.rank+'</b><span><b>'+esc(x.name)+'</b>'+
    (x.is_group_member===false?' <span class="guest-badge">'+esc(guestLabel(p(x.id)))+'</span>':'')+
    '<div class="muted rankingParticipation91">'+x.tournamentIds.size+' tournoi'+(x.tournamentIds.size>1?'s':'')+' • '+x.matchIds.size+' match'+(x.matchIds.size>1?'s':'')+'</div></span>'+
    '<b class="right">'+value+' '+unit+(value>1?'s':'')+(today?' <small class="rankingDelta91">+'+today+' aujourd’hui</small>':'')+'</b></div>';
}
let rankingRequest91=0,rankingContext91='';
async function renderRanking(){
  const request=++rankingRequest91,season=syncRankingSeason91(),mode=S.rankMode;
  const context=[S.workspace?.id,mode,mode==='season'?season?.id:(S.rankingTournamentId||S.activeTour)].join('|');
  const status=$('#rankingStatus91');
  const seasonShareCard=$('#seasonPublicShareCard'),seasonShareInput=$('#seasonPublicShareLink');
  if(seasonShareCard)seasonShareCard.classList.toggle('hidden',!isAdmin());
  if(seasonShareInput)seasonShareInput.value=seasonPublicRankingLink();
  if(context!==rankingContext91){
    rankingContext91=context;
    for(const id of ['scorerRank','assistRank','playerTrophyRank','adminTopPlayerRank','teamRank']){
      const box=$('#'+id);if(box)box.innerHTML='<p class="muted">Chargement…</p>';
    }
    for(const id of ['togglePlayerTrophyRank','toggleAdminTopPlayerRank'])$('#'+id)?.classList.add('hidden');
    if($('#shareText'))$('#shareText').value='';
    if($('#rankTabs64'))$('#rankTabs64').replaceChildren();
    window.SWEApplyRankLimits?.();
    if(status)status.textContent='Chargement du classement…';
  }
  try{
  const ds=await rankingDataset(),goals=ds.goals,matches=ds.matches,tournaments=ds.tournaments;
  if(request!==rankingRequest91)return;
  // Daily contribution is based on the tournament's local date, not the goal's
  // insertion timestamp (a goal can be corrected after the tournament).
  const now=new Date();
  const todayKey=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  const todayTournamentIds=new Set(tournaments.filter(t=>String(t.tournament_date||'').slice(0,10)===todayKey).map(t=>String(t.id)));
  const stats=new Map(S.players.map(x=>[x.id,{id:x.id,name:x.name,is_group_member:x.is_group_member,guest_of_player_id:x.guest_of_player_id,g:0,a:0,todayG:0,todayA:0,matchIds:new Set(),tournamentIds:new Set()}]));
  const matchMap=new Map(matches.map(m=>[m.id,m]));
  goals.forEach(g=>{
    const m=matchMap.get(g.match_id);
    if(!g.is_own_goal&&stats.has(canonicalPlayerId(g.scorer_player_id))){
      const s=stats.get(canonicalPlayerId(g.scorer_player_id));s.g++;if(m&&todayTournamentIds.has(String(m.tournament_id)))s.todayG++;s.matchIds.add(g.match_id);if(m)s.tournamentIds.add(m.tournament_id);
    }
    if(g.assister_player_id&&stats.has(canonicalPlayerId(g.assister_player_id))){
      const a=stats.get(canonicalPlayerId(g.assister_player_id));a.a++;if(m&&todayTournamentIds.has(String(m.tournament_id)))a.todayA++;a.matchIds.add(g.match_id);if(m)a.tournamentIds.add(m.tournament_id);
    }
  });

  // One roster query for the season. Do not reread each team for the title table.
  const tournamentIds=tournaments.map(t=>t.id);
  let seasonTeams=[];
  if(tournamentIds.length){
    const {data,error}=await sb.from('teams').select('id,name,tournament_id,team_players(player_id,team_id)').in('tournament_id',tournamentIds);
    if(error)throw error;
    seasonTeams=data||[];
  }
  if(request!==rankingRequest91)return;
  for(const tour of tournaments){
    const tp=seasonTeams.filter(x=>x.tournament_id===tour.id).flatMap(x=>x.team_players||[]);
    const playerTeam=new Map(tp.map(x=>[canonicalPlayerId(x.player_id),x.team_id]));
    const tourMatches=matches.filter(m=>m.tournament_id===tour.id);
    for(const [playerId,teamId] of playerTeam.entries()){
      const s=stats.get(playerId);if(!s)continue;
      const played=tourMatches.filter(m=>m.home_team_id===teamId||m.away_team_id===teamId);
      if(played.length){
        s.tournamentIds.add(tour.id);
        played.forEach(m=>s.matchIds.add(m.id));
      }
    }
  }

  const allMatchIds=matches.map(m=>m.id);
  let rankingAssignments=[];
  if(allMatchIds.length){
    const {data:ma,error:maError}=await sb.from('match_player_assignments').select('*').in('match_id',allMatchIds);
    if(!maError)rankingAssignments=ma||[];
  }
  if(request!==rankingRequest91)return;

  const playerSeasonStats=new Map(S.players.map(x=>[x.id,{
    id:x.id,name:x.name,is_group_member:x.is_group_member,
    trophies:0,matchWins:0,g:0,a:0,ratingTotal:0,ratingMatches:0,avg:0
  }]));
  goals.forEach(g=>{
    if(!g.is_own_goal&&playerSeasonStats.has(canonicalPlayerId(g.scorer_player_id)))playerSeasonStats.get(canonicalPlayerId(g.scorer_player_id)).g++;
    if(g.assister_player_id&&playerSeasonStats.has(canonicalPlayerId(g.assister_player_id)))playerSeasonStats.get(canonicalPlayerId(g.assister_player_id)).a++;
  });

  matches.forEach(m=>{
    const winner=m.competition_type==='fast_conquest'&&m.tie_break_winner_team_id?m.tie_break_winner_team_id:Number(m.home_score)>Number(m.away_score)?m.home_team_id:(Number(m.away_score)>Number(m.home_score)?m.away_team_id:null);
    rankingAssignments.filter(a=>a.match_id===m.id&&a.team_id).forEach(a=>{
      const st=playerSeasonStats.get(canonicalPlayerId(a.player_id));if(!st)return;
      if(winner&&String(a.team_id)===String(winner))st.matchWins++;
      if(S.workspaceFeatures.player_ratings_enabled){
        const rr=ratingForMatchPlayer(m,a.player_id,a.team_id,goals);
        if(rr&&(!window.SWERatingV2?.v2(m)||m.status==='finished')){st.ratingTotal+=rr.rating;st.ratingMatches++;}
      }
    });
  });

  for(const tour of tournaments.filter(t=>t.status==='finished'&&!tournamentInterrupted(t))){
    const tourMatches=matches.filter(m=>m.tournament_id===tour.id&&m.status==='finished');
    if(!tourMatches.length)continue;
    const tTeams=seasonTeams.filter(x=>x.tournament_id===tour.id);
    const rows=(tTeams||[]).map(x=>({id:x.id,name:x.name,mj:0,v:0,n:0,d:0,bp:0,bc:0,pts:0}));
    const sm=new Map(rows.map(x=>[x.id,x]));
    const kingScoring=globalThis.SWEKingScoring.create(tour,matches.filter(m=>m.tournament_id===tour.id),{legacyTieBreak:false});
    tourMatches.forEach(m=>{
      const a=sm.get(m.home_team_id),b=sm.get(m.away_team_id);if(!a||!b)return;
      a.mj++;b.mj++;a.bp+=Number(m.home_score||0);a.bc+=Number(m.away_score||0);b.bp+=Number(m.away_score||0);b.bc+=Number(m.home_score||0);
      const winPoints=kingScoring.victoryPoints(m),winner=kingScoring.winner(m);
      if(winner===m.home_team_id){a.v++;b.d++;a.pts+=winPoints}
      else if(winner===m.away_team_id){b.v++;a.d++;b.pts+=winPoints}
      else{a.n++;b.n++;a.pts++;b.pts++}
    });
    rows.sort((a,b)=>b.pts-a.pts||(b.bp-b.bc)-(a.bp-a.bc)||b.bp-a.bp||a.name.localeCompare(b.name));
    const champion=tour.format==='fast_conquest'?rows.find(r=>r.id===tour.rotation_state?.fast_conquest?.champion):rows[0];if(!champion)continue;
    const mids=new Set(tourMatches.map(m=>m.id));
    const champs=new Set(rankingAssignments.filter(a=>mids.has(a.match_id)&&String(a.team_id)===String(champion.id)).map(a=>canonicalPlayerId(a.player_id)));
    champs.forEach(pid=>{if(playerSeasonStats.has(pid))playerSeasonStats.get(pid).trophies++;});
  }
  playerSeasonStats.forEach(s=>{s.avg=s.ratingMatches?s.ratingTotal/s.ratingMatches:0;});

  renderTeamRanking();
  const segments64=new Map(S.players.map(x=>[x.id,memberType64(x)]));
  memberTabs64('rankTabs64',key=>{
  const include64=x=>key==='all'||segments64.get(x.id)===key;
  const trophyRows=[...playerSeasonStats.values()].filter(include64).filter(x=>x.trophies||x.matchWins||x.g||x.a)
    .sort((a,b)=>b.trophies-a.trophies||b.matchWins-a.matchWins||b.g-a.g||b.a-a.a||b.avg-a.avg||a.name.localeCompare(b.name));
  const topPlayerRows=[...playerSeasonStats.values()].filter(include64).filter(x=>x.ratingMatches)
    .sort((a,b)=>b.avg-a.avg||b.g-a.g||b.a-a.a||b.trophies-a.trophies||a.name.localeCompare(b.name));

  let trophyExpanded=false,adminTopExpanded=false;
  const renderTrophies=()=>{
    const visible=trophyExpanded?trophyRows:trophyRows.slice(0,10);
    const box=$('#playerTrophyRank');
    if(box)box.innerHTML=visible.map((x,i)=>{
      const pos=trophyRows.indexOf(x)+1;
      return '<div class="rank '+(x.is_group_member===false?'guest-row':'')+'"><b>'+(pos===1?'👑':pos)+'</b><span><b>'+esc(x.name)+'</b>'+(x.is_group_member===false?' <span class="guest-badge">Invité</span>':'')+'<div class="muted">'+x.matchWins+' victoire'+(x.matchWins>1?'s':'')+' de match • ⚽ '+x.g+' • 🎯 '+x.a+(x.ratingMatches?' • ⭐ '+x.avg.toFixed(1):'')+'</div></span><b class="right">🏆 '+x.trophies+'</b></div>';
    }).join('')||'<p class="muted">Aucun trophée enregistré.</p>';
    const b=$('#togglePlayerTrophyRank');if(b){b.classList.toggle('hidden',trophyRows.length<=10);b.textContent=trophyExpanded?'Réduire':'Développer';}
  };
  const renderAdminTop=()=>{
    const visible=adminTopExpanded?topPlayerRows:topPlayerRows.slice(0,10);
    const box=$('#adminTopPlayerRank');
    if(box)box.innerHTML=visible.map((x,i)=>{
      const pos=topPlayerRows.indexOf(x)+1;
      return '<div class="rank '+(x.is_group_member===false?'guest-row':'')+'"><b>'+(pos===1?'👑':pos)+'</b><span><b>'+esc(x.name)+'</b>'+(x.is_group_member===false?' <span class="guest-badge">Invité</span>':'')+'<div class="muted">'+x.ratingMatches+' match'+(x.ratingMatches>1?'s':'')+' • 🏆 '+x.trophies+' • ⚽ '+x.g+' • 🎯 '+x.a+'</div></span><b class="right">⭐ '+x.avg.toFixed(1)+'</b></div>';
    }).join('')||'<p class="muted">Aucune note disponible.</p>';
    const b=$('#toggleAdminTopPlayerRank');if(b){b.classList.toggle('hidden',topPlayerRows.length<=10);b.textContent=adminTopExpanded?'Réduire':'Développer';}
  };
  renderTrophies();renderAdminTop();
  if($('#togglePlayerTrophyRank'))$('#togglePlayerTrophyRank').onclick=()=>{trophyExpanded=!trophyExpanded;renderTrophies();};
  if($('#toggleAdminTopPlayerRank'))$('#toggleAdminTopPlayerRank').onclick=()=>{adminTopExpanded=!adminTopExpanded;renderAdminTop();};
  if($('#sharePlayerTrophyRank'))$('#sharePlayerTrophyRank').onclick=async()=>{
    let text='🏆 TROPHÉES REMPORTÉS PAR JOUEUR\\n\\n';
    trophyRows.forEach((x,i)=>text+=(i+1)+'. '+x.name+' — '+x.trophies+' trophée'+(x.trophies>1?'s':'')+' • '+x.matchWins+' victoire'+(x.matchWins>1?'s':'')+' • ⚽ '+x.g+' • 🎯 '+x.a+'\\n');
    if(navigator.share){try{await navigator.share({title:'Trophées remportés par joueur',text});return}catch(e){}}
    try{await navigator.clipboard.writeText(text);toast('Classement des trophées copié ✅')}catch(e){toast('Copie impossible')}
  };

  let scor=[...stats.values()].filter(include64).filter(x=>x.g||x.matchIds.size||x.tournamentIds.size)
    .sort((a,b)=>b.g-a.g||b.a-a.a||a.name.localeCompare(b.name));
  let ass=[...stats.values()].filter(include64).filter(x=>x.a)
    .sort((a,b)=>b.a-a.a||b.g-a.g||a.name.localeCompare(b.name));
  scor=competitionRanks(scor,'g');ass=competitionRanks(ass,'a');

  $('#scorerRank').innerHTML=scor.map(x=>rankingPlayerRow91(x,'g')).join('')||'<p class="muted">Aucune donnée</p>';
  $('#assistRank').innerHTML=ass.map(x=>rankingPlayerRow91(x,'a')).join('')||'<p class="muted">Aucune donnée</p>';
  window.SWEApplyRankLimits?.();

  let txt='⚽ '+(mode==='season'?'CLASSEMENT BUTEURS — '+(season?.name||'Saison'):'CLASSEMENT BUTEURS DU TOURNOI')+'\n\n';
  scor.forEach(x=>txt+=x.rank+'. '+x.name+' — '+x.g+' but'+(x.g>1?'s':'')+' • '+x.tournamentIds.size+' tournoi'+(x.tournamentIds.size>1?'s':'')+' • '+x.matchIds.size+' match'+(x.matchIds.size>1?'s':'')+'\n');
  txt+='\n🎯 PASSEURS\n';
  ass.forEach(x=>txt+=x.rank+'. '+x.name+' — '+x.a+' passe'+(x.a>1?'s':'')+'\n');
  txt+='\n🏆 TROPHÉES REMPORTÉS PAR JOUEUR\n';
  trophyRows.forEach((x,i)=>txt+=(i+1)+'. '+x.name+' — '+x.trophies+' trophée'+(x.trophies>1?'s':'')+'\n');
  if(S.workspaceFeatures.player_ratings_enabled){
    txt+='\n⭐ TOP PLAYER\n';
    topPlayerRows.forEach((x,i)=>txt+=(i+1)+'. '+x.name+' — '+x.avg.toFixed(1)+'/10\n');
  }
  $('#shareText').value=txt;
  });
  if(status)status.textContent='';
  }catch(error){
    if(request!==rankingRequest91)return;
    if(status)status.textContent='Impossible de charger le classement. Réessaie dans un instant.';
    throw error;
  }
}

function renderTeamRanking(){
 const tour=currentTour();
 if(tour?.format==='fast_conquest'&&tour.rotation_state?.fast_conquest&&window.SWE_FAST_ENGINE){
  const state=tour.rotation_state.fast_conquest,standings=window.SWE_FAST_ENGINE.standings(state),
    ids=state.finalRanking||state.ranking||standings.map(r=>r.id);
  $('#teamRank').innerHTML=ids.map((id,i)=>'<div class="rank"><b>'+(i+1)+'</b><span>'+esc(S.teams.find(t=>t.id===id)?.name||'Équipe')+'</span><b class="right">'+(state.finalRanking?(i===0?'🏆 Champion':''):(standings.find(r=>r.id===id)?.points||0)+' pts')+'</b></div>').join('');
  return;
 }
 const kingScoring=globalThis.SWEKingScoring.create(tour,S.matches);
 const rows=S.teams.map(x=>({id:x.id,name:x.name,mj:0,v:0,n:0,d:0,bp:0,bc:0,pts:0})),
   map=new Map(rows.map(x=>[x.id,x]));
 S.matches.filter(m=>m.status==='finished').forEach(m=>{
  const h=map.get(m.home_team_id),a=map.get(m.away_team_id);if(!h||!a)return;
  const hs=Number(m.home_score||0),as=Number(m.away_score||0),winPoints=kingScoring.victoryPoints(m);
  h.mj++;a.mj++;h.bp+=hs;h.bc+=as;a.bp+=as;a.bc+=hs;
  const winner=kingScoring.winner(m);
  if(winner===m.home_team_id){h.v++;a.d++;h.pts+=winPoints}
  else if(winner===m.away_team_id){a.v++;h.d++;a.pts+=winPoints}
  else{h.n++;a.n++;h.pts++;a.pts++}
 });
 rows.sort((a,b)=>b.pts-a.pts||(b.bp-b.bc)-(a.bp-a.bc)||b.bp-a.bp||a.name.localeCompare(b.name,'fr'));
 $('#teamRank').innerHTML=rows.map((x,i)=>'<div class="rank"><b>'+(i+1)+'</b><span>'+esc(x.name)+' <span class="muted">('+x.mj+' MJ)</span></span><b class="right">'+x.pts+' pts</b></div>').join('')||'<p class="muted">Aucune équipe</p>';
}
document.querySelectorAll('.rankMode').forEach(b=>b.onclick=()=>{S.rankMode=b.dataset.mode;renderRanking().catch(()=>toast('Impossible de charger le classement.'))});
if($('#rankingSeason91'))$('#rankingSeason91').onchange=()=>{S.rankingSeasonId=$('#rankingSeason91').value;S.rankMode='season';renderRanking().catch(()=>toast('Impossible de charger le classement.'))};
$('#shareWhatsapp').onclick=async()=>{const text=$('#shareText').value;if(navigator.share){try{await navigator.share({title:'Classement du tournoi',text});return}catch{}}await navigator.clipboard.writeText(text);toast('Résumé copié')};
if($('#copySeasonPublicShareLink'))$('#copySeasonPublicShareLink').onclick=async()=>{const link=$('#seasonPublicShareLink').value;if(!link)return toast('Aucune saison active.');try{await navigator.clipboard.writeText(link);toast('Lien de la saison copié ✅')}catch(e){$('#seasonPublicShareLink').select();document.execCommand('copy');toast('Lien de la saison copié ✅')}};
if($('#shareSeasonPublicShareLink'))$('#shareSeasonPublicShareLink').onclick=async()=>{const link=$('#seasonPublicShareLink').value;if(!link)return toast('Aucune saison active.');const season=selectedRankingSeason91(),seasonName=String(season?.name||'en cours').replace(/^saison\s+/i,''),message='Voici les résultats de la saison '+seasonName;if(navigator.share){try{await navigator.share({title:'Résultats de la saison SWÉ',text:message,url:link});return}catch(e){if(e.name==='AbortError')return}}try{await navigator.clipboard.writeText(message+'\n'+link);toast('Message et lien copiés ✅')}catch(e){toast('Partage indisponible')}};
if($('#openSeasonPublicShareLink'))$('#openSeasonPublicShareLink').onclick=()=>{const link=$('#seasonPublicShareLink').value;if(link)window.open(link,'_blank','noopener')};

function subscribeRealtime(){if(S.channel)sb.removeChannel(S.channel);let timer;const reload=()=>{clearTimeout(timer);timer=setTimeout(async()=>await loadAll(),250)};S.channel=sb.channel('tournoi-manager').on('postgres_changes',{event:'*',schema:'public',table:'players'},reload).on('postgres_changes',{event:'*',schema:'public',table:'seasons'},reload).on('postgres_changes',{event:'*',schema:'public',table:'tournaments'},reload).on('postgres_changes',{event:'*',schema:'public',table:'tournament_players'},reload).on('postgres_changes',{event:'*',schema:'public',table:'workspace_members'},reload).on('postgres_changes',{event:'*',schema:'public',table:'workspace_invites'},reload).on('postgres_changes',{event:'*',schema:'public',table:'teams'},reload).on('postgres_changes',{event:'*',schema:'public',table:'team_players'},reload).on('postgres_changes',{event:'*',schema:'public',table:'matches'},reload).on('postgres_changes',{event:'*',schema:'public',table:'goals'},reload).on('postgres_changes',{event:'*',schema:'public',table:'match_player_assignments'},reload).subscribe()}

if('serviceWorker' in navigator){
  // Do not mistake a service worker claiming an already-current page for an update.
  // Never interrupt the public registration/payment forms or a live score entry.
  const pageBuild104='king-points131', dismissedKey104='swe-update-dismissed-build104';
  let dismissed104='', latest104='', previousController104=navigator.serviceWorker.controller;
  function controllerBuild104(worker){
    return new Promise(resolve=>{
      if(!worker||typeof MessageChannel==='undefined'){resolve('');return;}
      const channel=new MessageChannel();
      const finish=value=>{clearTimeout(timer);channel.port1.close();resolve(typeof value==='string'?value:'');};
      const timer=setTimeout(()=>finish(''),1800);
      channel.port1.onmessage=event=>finish(event.data?.build);
      try{worker.postMessage({type:'SWE_GET_BUILD'},[channel.port2]);}catch(_){finish('');}
    });
  }
  async function checkNewVersion104(){
    const controller=navigator.serviceWorker.controller;
    const build=await controllerBuild104(controller);
    if(!build||controller!==navigator.serviceWorker.controller)return;
    const existing=document.getElementById('sweNewVersionReady550');
    if(build===pageBuild104){existing?.remove();return;}
    // Public link visitors receive the new assets on their next visit.
    if(publicTokenFromUrl||shortCodeFromUrl||paymentShortCodeFromUrl||inviteIdFromUrl||S.publicMode||!S.session)return;
    let dismissed=dismissed104;
    try{dismissed=localStorage.getItem(dismissedKey104)||dismissed;}catch(_){}
    if(dismissed===build){existing?.remove();return;}
    if(existing&&latest104===build)return;
    existing?.remove();latest104=build;
    const bar=document.createElement('div');bar.id='sweNewVersionReady550';
    bar.setAttribute('role','status');
    bar.style.cssText='position:fixed;bottom:15px;right:16px;max-width:min(420px,calc(100vw - 32px));z-index:999999;background:#0e3155;color:#fff;border:1px solid #66c4ed;border-radius:15px;padding:12px 14px;box-shadow:0 12px 32px #0003;display:flex;align-items:center;gap:8px;flex-wrap:wrap';
    const text=document.createElement('span');text.textContent='Une nouvelle version de SWÉ est disponible. Actualise quand tu as terminé tes saisies.';text.style.cssText='flex:1 0 100%;font-size:13px';
    const button=document.createElement('button');button.type='button';button.textContent='Actualiser SWÉ';button.onclick=()=>location.reload();
    const later=document.createElement('button');later.type='button';later.textContent='Plus tard';later.onclick=()=>{dismissed104=build;try{localStorage.setItem(dismissedKey104,build);}catch(_){}bar.remove();};
    bar.append(text,button,later);document.body.append(bar);
  }
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    const previous=previousController104;previousController104=navigator.serviceWorker.controller;
    if(previous&&previous!==previousController104)checkNewVersion104().catch(()=>{});
  });
  navigator.serviceWorker.register('./sw.js?v=550-single-runtime',{updateViaCache:'none'})
    .then(reg=>{reg.update().catch(()=>{});}).catch(()=>{});
}

let publicViewer;
sb.auth.onAuthStateChange((event,session)=>{
  if((publicTokenFromUrl||shortCodeFromUrl)&&['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','TOKEN_REFRESHED'].includes(event)){
    const viewer=session?.user?.id||null;
    const changed=publicViewer!==undefined && publicViewer!==viewer;
    publicViewer=viewer;
    if(changed && publicBootState?.loaded)location.reload();
    return;
  }
  if(event==='PASSWORD_RECOVERY'){S.session=session;showRecoveryForm();return}if((event==='TOKEN_REFRESHED'||event==='SIGNED_IN') && S.workspace && session?.user.id===S.session?.user.id && document.querySelector('#view-players.active')){S.session=session;return}setTimeout(authState,0)});

function latestTournamentForVisual(){
  return currentTour()||S.tournaments[0]||null;
}

const VISUAL_W=1080, VISUAL_H=1350;
let currentVisualBlob=null;
let currentVisualFilename='tournoi-du-dimanche.png';

function vRoundRect(ctx,x,y,w,h,r,fill,stroke){
  const rr=Math.min(r,w/2,h/2);
  ctx.beginPath();
  ctx.moveTo(x+rr,y);ctx.arcTo(x+w,y,x+w,y+h,rr);ctx.arcTo(x+w,y+h,x,y+h,rr);
  ctx.arcTo(x,y+h,x,y,rr);ctx.arcTo(x,y,x+w,y,rr);ctx.closePath();
  if(fill){ctx.fillStyle=fill;ctx.fill();}
  if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}
}
function vText(ctx,text,x,y,maxWidth,font,color,align='left'){
  ctx.font=font;ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='alphabetic';
  ctx.fillText(String(text),x,y,maxWidth);
}
function vWrap(ctx,text,maxWidth){
  const words=String(text||'').split(/\s+/);const lines=[];let line='';
  words.forEach(word=>{
    const test=line?line+' '+word:word;
    if(ctx.measureText(test).width>maxWidth && line){lines.push(line);line=word}else line=test;
  });
  if(line)lines.push(line);
  return lines;
}
function vDrawWrapped(ctx,text,x,y,maxWidth,lineHeight,font,color,maxLines=3){
  ctx.font=font;ctx.fillStyle=color;ctx.textAlign='left';
  const lines=vWrap(ctx,text,maxWidth).slice(0,maxLines);
  lines.forEach((line,i)=>ctx.fillText(line,x,y+i*lineHeight,maxWidth));
  return y+lines.length*lineHeight;
}
function visualDate(t){
  try{return new Date((t?.tournament_date||'')+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'2-digit',month:'long',year:'numeric'})}
  catch(e){return t?.tournament_date||''}
}
function visualTheme(ctx,title,t){
  const g=ctx.createLinearGradient(0,0,1080,1350);
  g.addColorStop(0,'#08291d');g.addColorStop(.6,'#0d3b29');g.addColorStop(1,'#061c14');
  ctx.fillStyle=g;ctx.fillRect(0,0,VISUAL_W,VISUAL_H);
  ctx.globalAlpha=.08;ctx.fillStyle='#ffffff';
  for(let i=0;i<16;i++){ctx.beginPath();ctx.arc(80+i*75,110+(i%3)*42,22,0,Math.PI*2);ctx.fill()}
  ctx.globalAlpha=1;
  vText(ctx,'⚽ SWÉ TOURNAMENT 5/5',70,105,940,'700 34px Arial','#9ee6b8');
  vText(ctx,title,70,180,940,'800 62px Arial','#ffffff');
  vText(ctx,visualDate(t),70,228,940,'500 28px Arial','#c9e7d5');
  ctx.fillStyle='#36c36c';ctx.fillRect(70,258,115,7);
}
function visualFooter(ctx,t){
  vText(ctx,(t?.name||'SWÉ TOURNAMENT 5/5'),70,1292,760,'600 24px Arial','#a8c9b6');
  vText(ctx,'Généré par l’app',1010,1292,300,'500 22px Arial','#7da28e','right');
}

function makeVisualTeams(ctx,t){
  visualTheme(ctx,'ÉQUIPES',t);
  let y=320;
  const cards=S.teams.slice(0,8);
  cards.forEach((team,idx)=>{
    const ids=teamPlayerIds(team.id);
    const names=ids.map(id=>playerDisplayName(p(id))).filter(Boolean);
    const cardH=Math.max(118,78+Math.ceil(names.length/2)*38);
    vRoundRect(ctx,70,y,940,cardH,24,'#ffffff');
    const bg=sweTeamColor(team),fg=sweTeamTextColor(bg);
    vRoundRect(ctx,90,y+22,185,52,15,bg);
    vText(ctx,'👕 '+team.name,182,y+57,165,'800 23px Arial',fg,'center');
    vText(ctx,sweTeamColorLabel(team),295,y+57,120,'700 18px Arial','#66756e');
    const balance=S.teamBalanceScores.find(x=>String(x.team_id)===String(team.id));
    if(balance){
      vText(ctx,'🐶 Chien Boul Academy '+(Number(balance.team_score||0)*2).toFixed(1)+'/10',930,y+58,310,'700 19px Arial','#0c6b3d','right');
    }
    let tx=285,ty=y+50;
    names.forEach((name,i)=>{
      const col=i%2,row=Math.floor(i/2);
      vText(ctx,'• '+name,tx+col*345,ty+row*38,320,'600 24px Arial','#183428');
    });
    y+=cardH+20;
  });
  if(!cards.length)vText(ctx,'Aucune équipe créée',70,390,940,'600 34px Arial','#ffffff');
  const subs=tournamentCommonSubstitutes();
  if(subs.length && y<1195){
    const h=Math.max(74,54+Math.ceil(subs.length/3)*30);
    vRoundRect(ctx,70,y,940,h,20,'#fff4d6');
    vText(ctx,'🟠 REMPLAÇANTS COMMUNS',95,y+38,300,'800 21px Arial','#9a5a00');
    subs.forEach((pl,i)=>{const col=i%3,row=Math.floor(i/3);vText(ctx,playerDisplayName(pl),405+col*195,y+36+row*30,180,'600 18px Arial','#5b4a2e');});
  }
  visualFooter(ctx,t);
}

function makeVisualResults(ctx,t){
  visualTheme(ctx,'RÉSULTATS',t);
  let y=315;
  const matches=S.matches.slice(0,12);
  matches.forEach((m,i)=>{
    const home=tm(m.home_team_id)?.name||'?';
    const away=tm(m.away_team_id)?.name||'?';
    vRoundRect(ctx,70,y,940,76,20,'#ffffff');
    vText(ctx,'M'+(i+1),102,y+49,70,'800 22px Arial','#0c6b3d');
    vText(ctx,home,205,y+49,270,'700 25px Arial','#183428','right');
    vRoundRect(ctx,480,y+15,120,48,14,'#0d3b29');
    vText(ctx,(m.home_score??0)+' - '+(m.away_score??0),540,y+49,105,'800 28px Arial','#ffffff','center');
    vText(ctx,away,625,y+49,270,'700 25px Arial','#183428');
    if(m.pitch)vText(ctx,m.pitch,975,y+49,120,'600 20px Arial','#6b8075','right');
    y+=90;
  });
  if(!matches.length)vText(ctx,'Aucun match enregistré',70,390,940,'600 34px Arial','#ffffff');
  visualFooter(ctx,t);
}

function tournamentScorerVisualData(){
  const stats=new Map(S.players.map(x=>[x.id,{id:x.id,name:x.name,g:0,guest:x.is_group_member===false}]));
  S.goals.forEach(g=>{if(!g.is_own_goal&&stats.has(g.scorer_player_id))stats.get(g.scorer_player_id).g++});
  let arr=[...stats.values()].filter(x=>x.g).sort((a,b)=>b.g-a.g||a.name.localeCompare(b.name));
  let prev=null,rank=0;
  return arr.map((x,i)=>{if(x.g!==prev){rank=i+1;prev=x.g}return {...x,rank}});
}
function makeVisualScorers(ctx,t){
  visualTheme(ctx,'CLASSEMENT BUTEURS',t);
  const arr=tournamentScorerVisualData().slice(0,14);
  let y=315;
  arr.forEach((x,i)=>{
    const podium=x.rank<=3;
    vRoundRect(ctx,70,y,940,64,18,podium?'#e9f8ef':'#ffffff');
    const medal=x.rank===1?'🥇':x.rank===2?'🥈':x.rank===3?'🥉':String(x.rank);
    vText(ctx,medal,105,y+43,60,'800 27px Arial','#0c6b3d');
    vText(ctx,x.name+(x.guest?'  • Guest':''),190,y+43,630,'700 25px Arial',x.guest?'#718079':'#183428');
    vText(ctx,x.g+' but'+(x.g>1?'s':''),955,y+43,160,'800 26px Arial','#0c6b3d','right');
    y+=76;
  });
  if(!arr.length)vText(ctx,'Aucun but enregistré',70,390,940,'600 34px Arial','#ffffff');
  visualFooter(ctx,t);
}

async function generateVisual(kind){
  const t=latestTournamentForVisual();
  if(!t)return toast('Aucun tournoi disponible.');
  const canvas=$('#visualCanvas'),ctx=canvas.getContext('2d');
  canvas.width=VISUAL_W;canvas.height=VISUAL_H;
  if(kind==='teams')makeVisualTeams(ctx,t);
  else if(kind==='results')makeVisualResults(ctx,t);
  else makeVisualScorers(ctx,t);
  currentVisualFilename='tournoi-'+kind+'-'+(t.tournament_date||'').replaceAll('-','')+'.png';
  currentVisualBlob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png',1));
  $('#visualPreviewBox').classList.remove('hidden');
  $('#visualPreviewBox').scrollIntoView({behavior:(matchMedia('(pointer:coarse)').matches?'auto':'smooth'),block:'center'});
  toast('Visuel généré ✅');
}

async function saveCurrentVisual(){
  if(!currentVisualBlob)return toast('Génère d’abord un visuel.');
  const url=URL.createObjectURL(currentVisualBlob);
  const a=document.createElement('a');a.href=url;a.download=currentVisualFilename;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
async function shareCurrentVisual(){
  if(!currentVisualBlob)return toast('Génère d’abord un visuel.');
  const file=new File([currentVisualBlob],currentVisualFilename,{type:'image/png'});
  if(navigator.canShare && navigator.canShare({files:[file]}) && navigator.share){
    try{
      await navigator.share({files:[file],title:'SWÉ TOURNAMENT 5/5'});

      return;
    }catch(e){if(e.name==='AbortError')return;}
  }
  saveCurrentVisual();
  toast('Partage de fichier non disponible : image enregistrée.');
}
$('#visualTeams').onclick=()=>generateVisual('teams');
$('#visualResults').onclick=()=>generateVisual('results');
$('#visualScorers').onclick=()=>generateVisual('scorers');
$('#downloadVisual').onclick=saveCurrentVisual;
$('#shareVisual').onclick=shareCurrentVisual;
$('#closeVisual').onclick=()=>$('#visualPreviewBox').classList.add('hidden');

function publicHistoryReturnUrl(token){
  const q=swePublicParams();
  const out=new URLSearchParams();
  out.set('public',token);
  for(const key of ['tournament','view','mode','league']){
    const value=q.get(key);
    if(value)out.set(key,value);
  }
  return APP_URL+'?'+out.toString();
}
// Legacy tournaments can predate season_id. Prefer a bounded season when
// its dates overlap an open-ended season, and keep each result in one group.
function registrationHistoryGroups(tournaments,seasons,registration){
  const datedSeasons=seasons.filter(s=>s.starts_on||s.ends_on).sort((a,b)=>
    Number(!!(b.starts_on&&b.ends_on))-Number(!!(a.starts_on&&a.ends_on))||
    String(b.starts_on||'').localeCompare(String(a.starts_on||'')));
  const seasonOf=t=>t?.season_id||datedSeasons.find(s=>t?.tournament_date&&
    (!s.starts_on||s.starts_on<=t.tournament_date)&&(!s.ends_on||t.tournament_date<=s.ends_on))?.id;
  const active=seasonOf(registration)||seasons.find(s=>s.is_active)?.id||null;
  const current={key:active,title:'Historique saison en cours',tournaments:[]};
  const archives=new Map();
  const ordered=tournaments.filter(t=>t.status==='finished'&&t.format!=='league').sort((a,b)=>
    String(b.tournament_date||'').localeCompare(String(a.tournament_date||''))||
    String(b.start_time||'').localeCompare(String(a.start_time||''))||String(b.id).localeCompare(String(a.id)));
  for(const tournament of ordered){
    const key=seasonOf(tournament)??(seasons.length===1&&!datedSeasons.length?active:null);
    if(key===active){current.tournaments.push(tournament);continue;}
    if(!archives.has(key))archives.set(key,{key,tournaments:[]});
    archives.get(key).tournaments.push(tournament);
  }
  // The groups are already ordered by their most recent finished tournament.
  const past=[...archives.values()];
  let number=past.filter(group=>group.key).length;
  for(const group of past){
    const name=seasons.find(s=>s.id===group.key)?.name||'';
    const explicit=/^saison\s+(\d{1,2})(?:\s|$|[–—-])/i.exec(name);
    group.title=group.key?'Historique saison '+(explicit?.[1]||number):'Historique hors saison';
    if(group.key)number--;
  }
  return [current,...past];
}
function publicHistoryUrl(token,historyId){
  const q=swePublicParams();
  const stored=sweStoredPublicRegistrationContext();
  const remembered=stored.public===String(token)?stored:{};
  const out=new URLSearchParams();
  out.set('public',token);
  out.set('history',historyId);
  const short=q.get('s')||remembered.s;if(/^[A-Za-z0-9]{1,32}$/.test(short||''))out.set('from_s',short);
  for(const key of ['tournament','view','mode','league']){
    const value=q.get(key)||remembered[key];
    if(value)out.set('from_'+key,value);
  }
  return APP_URL+'?'+out.toString();
}
function publicHistoryBackUrl(token){
  if(window.SWEAppReturn?.historyLink&&swePublicParams().get('history'))return window.SWEAppReturn.historyLink(swePublicParams(),token);
  const q=swePublicParams();
  const stored=sweStoredPublicRegistrationContext();
  const remembered=stored.public===String(token)?stored:{};
  const short=q.get('from_s')||remembered.s;if(/^[A-Za-z0-9]{1,32}$/.test(short||''))return APP_URL+'?s='+encodeURIComponent(short);
  const out=new URLSearchParams();
  out.set('public',token);
  for(const key of ['tournament','view','mode','league']){
    const value=q.get('from_'+key)||remembered[key];
    if(value)out.set(key,value);
  }
  return APP_URL+'?'+out.toString();
}

function swePublicParams(){
  const q=new URLSearchParams(location.search);
  const r=window.__sweResolvedShortLink;
  if(r){
    if(r.tournament)q.set('tournament',r.tournament);
    if(r.view)q.set('view',r.view);
    if(r.league)q.set('league',r.league);
  }
  return q;
}
function sweRememberPublicRegistrationContext(){
  const q=swePublicParams();
  if(q.get('history'))return;
  const ctx={public:String(q.get('public')||publicTokenFromUrl||'')};
  for(const key of ['s','tournament','view','mode','league']){
    const v=q.get(key);
    if(v)ctx[key]=v;
  }
  if(ctx.tournament||ctx.view||ctx.mode||ctx.league){
    try{sessionStorage.setItem('swe_public_registration_context',JSON.stringify(ctx));}catch(e){}
  }
}
function sweStoredPublicRegistrationContext(){
  try{
    const raw=sessionStorage.getItem('swe_public_registration_context');
    const obj=raw?JSON.parse(raw):null;
    return obj&&typeof obj==='object'?obj:{};
  }catch(e){return {}}
}
function paymentMoney(cents){
  return (Number(cents||0)/100).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
}
function paymentReportPrint(report,editorName=''){
  if(!report)return;
  let host=document.getElementById('swePaymentPrintHost');
  if(host)host.remove();
  host=document.createElement('div');
  host.id='swePaymentPrintHost';
  host.className='payment-print-host';
  const players=Array.isArray(report.players)?report.players:[];
  const walkins=Array.isArray(report.walkins)?report.walkins:[];
  const rows=[...players.map(r=>({...r,walkin:false})),...walkins.map(r=>({...r,walkin:true}))];
  const paid=rows.filter(r=>!!r.paid).length;
  const unpaid=rows.filter(r=>!r.paid).length;
  const total=rows.filter(r=>!!r.paid).reduce((sum,r)=>sum+Number(r.amount_cents||report.entry_fee_cents||0),0);
  const fmt=(iso)=>{if(!iso)return '—';try{return new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'}).format(new Date(iso));}catch(e){return String(iso)}};
  const body=rows.map(r=>'<tr><td>'+esc(r.player_name||'Joueur')+(r.walkin?' <small>(ajouté sur place)</small>':'')+'</td><td>'+esc(paymentMoney(r.amount_cents||report.entry_fee_cents||0))+'</td><td>'+(r.paid?'PAYÉ':'NON PAYÉ')+'</td><td>'+esc(r.collector_name||'—')+'</td><td>'+esc(fmt(r.paid_at))+'</td></tr>').join('');
  host.innerHTML='<div class="payment-print-sheet"><h1>'+esc(report.tournament_name||('Swé du '+(report.tournament_date||'')))+'</h1><p>Date du Swé : '+esc(report.tournament_date||'—')+' • Prix par participant : '+esc(paymentMoney(report.entry_fee_cents||0))+'</p>'+(editorName?'<p>Rapport édité par : '+esc(editorName)+'</p>':'')+'<div class="payment-print-summary"><b>'+paid+' payé'+(paid>1?'s':'')+'</b><b>'+unpaid+' non payé'+(unpaid>1?'s':'')+'</b><b>Total encaissé : '+esc(paymentMoney(total))+'</b></div><table><thead><tr><th>Joueur</th><th>Montant</th><th>Statut</th><th>Enregistré par</th><th>Date / heure</th></tr></thead><tbody>'+body+'</tbody></table><p class="payment-print-foot">Rapport de suivi manuel des paiements sur place — SWÉ Tournament.</p></div>';
  document.body.appendChild(host);
  requestAnimationFrame(()=>setTimeout(()=>window.print(),40));
}

async function bootPaymentDesk(token){
  S.publicMode=true;
  if(window.__swePublicRegistrationInterval){clearInterval(window.__swePublicRegistrationInterval);window.__swePublicRegistrationInterval=null;}
  $('#auth').classList.add('hidden');
  $('#main').classList.add('hidden');
  $('#publicView').classList.remove('hidden');
  const root=$('#publicView');
  root.innerHTML='<header class="top"><h1 class="public-title"><img src="./favicon.png?v=4218" class="brand-mark" alt="SWÉ">Suivi des paiements sur place</h1><div class="public-sub">SWÉ TOURNAMENT 5/5 • saisie manuelle uniquement</div></header><div class="card"><div id="paymentDeskContent"><p class="muted">Chargement de la liste des inscrits…</p></div></div>';
  let snapshot=null;
  const collectorStorageKey='swe_payment_collector_name';
  const rememberedCollector=()=>{try{return (localStorage.getItem(collectorStorageKey)||'').trim();}catch(e){return ''}};
  const saveCollector=(name,remember)=>{try{if(remember&&name.trim())localStorage.setItem(collectorStorageKey,name.trim());else if(!remember)localStorage.removeItem(collectorStorageKey);}catch(e){}};
  const fmtDateTime=(iso)=>{if(!iso)return '—';try{return new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'}).format(new Date(iso));}catch(e){return iso}};
  const getCollector=()=>($('#paymentDeskCollector')?.value||'').trim();
  const ensureCollector=()=>{const n=getCollector();if(!n){toast('Indique ton prénom / nom avant de continuer.');$('#paymentDeskCollector')?.focus();return '';}saveCollector(n,!!$('#paymentDeskRememberCollector')?.checked);return n;};
  async function loadDesk(){
    const content=$('#paymentDeskContent');if(!content)return;
    const {data,error}=await sb.rpc('payment_desk_snapshot',{p_token:token});
    if(error||!data){content.innerHTML='<h2 class="sectiontitle">Lien indisponible</h2><p class="muted">'+esc(error?.message||'Ce lien de suivi est invalide ou désactivé.')+'</p>';return;}
    snapshot=data;renderDesk();
  }
  const paidOnline=r=>r.payment_preference==='online'&&!!r.manual_paid_at;
  const placePrice=r=>Number((paidOnline(r)?snapshot.entry_fee_cents:snapshot.onsite_entry_fee_cents)??snapshot.entry_fee_cents??0);
  const dueAtDesk=r=>placePrice(r)+Number(r.cooler_choice_cents||0);
  function currentReport(){
    const all=(snapshot?.players||[]).filter(r=>r.present&&r.registration_status!=='late_withdrawal');
    return {tournament_name:snapshot?.tournament_name,tournament_date:snapshot?.tournament_date,entry_fee_cents:snapshot?.entry_fee_cents||0,
      players:all.map(r=>({player_name:r.player_name+(r.is_substitute?' (Remplaçant)':''),paid:!!r.manual_paid_at,paid_at:r.manual_paid_at,collector_name:r.manual_paid_collector_name,amount_cents:dueAtDesk(r)})),
      walkins:(snapshot?.walkins||[]).map(r=>({player_name:r.player_name,paid:true,paid_at:r.paid_at,collector_name:r.collector_name,amount_cents:r.amount_cents,walkin:true}))};
  }
  function renderDesk(){
    const content=$('#paymentDeskContent');if(!content||!snapshot)return;
    const all=(snapshot.players||[]).filter(r=>r.present||r.registration_status==='late_withdrawal');
    const confirmed=all.filter(r=>r.registration_status!=='waitlist'&&r.registration_status!=='late_withdrawal'&&!r.is_substitute);
    const substitutes=all.filter(r=>r.registration_status!=='late_withdrawal'&&!!r.is_substitute);
    const walkins=snapshot.walkins||[];
    const payable=all.filter(r=>r.present&&!['late_withdrawal','waitlist'].includes(r.registration_status));
    const paidCount=payable.filter(r=>!!r.manual_paid_at).length+walkins.length;
    const unpaidCount=Math.max(0,payable.filter(r=>!r.manual_paid_at).length);
    const price=Number(snapshot.entry_fee_cents||0);
    const adminDue=payable.filter(paidOnline).reduce((sum,r)=>sum+placePrice(r),0);
    const totalCollected=payable.filter(r=>r.manual_paid_at&&!paidOnline(r)).reduce((sum,r)=>sum+dueAtDesk(r),0)+walkins.reduce((sum,r)=>sum+Number(r.amount_cents||0),0);
    const savedName=rememberedCollector();
    content.innerHTML='<div class="row" style="align-items:flex-start;gap:12px;flex-wrap:wrap"><div style="flex:1;min-width:230px"><h2 class="sectiontitle" style="margin-bottom:5px">💶 '+esc(snapshot.tournament_name||('Swé du '+snapshot.tournament_date))+'</h2><div class="muted">📅 '+esc(snapshot.tournament_date||'')+'</div><div class="payment-price-highlight">Prix à payer : <b>'+esc(paymentMoney(price))+'</b> par joueur</div><div class="muted" style="margin-top:5px">Indique ton prénom, puis marque simplement qui a payé sur place.</div></div><button id="paymentDeskRefresh">↻ Actualiser</button></div>'+
      '<div class="player" style="margin-top:14px;background:#f8fafc"><label for="paymentDeskCollector"><b>👤 Ton prénom / nom</b></label><input id="paymentDeskCollector" maxlength="60" placeholder="Ex. Laurent" value="'+esc(savedName)+'" autocomplete="name" style="margin-top:6px"><label class="row" style="gap:8px;margin-top:8px;justify-content:flex-start"><input id="paymentDeskRememberCollector" type="checkbox" style="width:auto" '+(savedName?'checked':'')+'><span>Mémoriser ce nom sur cet appareil pour la prochaine fois</span></label><div class="muted" style="margin-top:5px">Le nom est enregistré avec chaque validation de paiement.</div></div>'+
      '<div class="grid g3" style="margin-top:14px"><div class="player" style="background:#eef8f2"><b style="font-size:1.2rem">'+paidCount+'</b><div class="muted">Payé'+(paidCount>1?'s':'')+'</div></div><div class="player" style="background:#fff3e8"><b style="font-size:1.2rem">'+unpaidCount+'</b><div class="muted">Non payé'+(unpaidCount>1?'s':'')+'</div></div><div class="player"><b style="font-size:1.2rem">'+esc(paymentMoney(totalCollected))+'</b><div class="muted">Encaissé sur place · glacière comprise</div></div><div class="player"><b>'+esc(paymentMoney(adminDue))+'</b><div class="muted">À verser par l’admin · places payées en ligne, hors glacière</div></div></div>'+
      '<div class="payment-walkin-card"><div><b>➕ Joueur absent de la liste</b><div class="muted">S’il se présente et paie, ajoute simplement son nom. Le montant utilisé sera '+esc(paymentMoney(price))+'.</div></div><div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px"><input id="paymentDeskWalkinName" maxlength="80" placeholder="Nom / prénom du joueur" style="flex:1;min-width:220px"><button id="paymentDeskAddWalkin" class="primary">Ajouter comme PAYÉ</button></div></div>'+
      '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:14px"><div style="flex:1;min-width:220px"><input id="paymentDeskSearch" placeholder="🔎 Rechercher un joueur" autocomplete="off"></div><button id="paymentDeskPrint">🖨️ Imprimer / Enregistrer PDF</button></div><div id="paymentDeskRows" style="margin-top:10px"></div>'+
      (substitutes.length?'<div class="payment-walkin-card" style="margin-top:16px;background:#fff8ed"><b>🟠 Remplaçants inscrits</b><div class="muted" style="margin-top:3px">'+substitutes.length+' remplaçant'+(substitutes.length>1?'s':'')+' figurent aussi sur la feuille de paiement.</div><div id="paymentDeskSubstitutes" style="margin-top:10px"></div></div>':'')+
      (walkins.length?'<div style="margin-top:16px"><h3 class="sectiontitle">Ajoutés sur place</h3><div id="paymentDeskWalkins"></div></div>':'')+
      '<div class="readonly-note" style="margin-top:12px">🔐 Lien privé : suivi manuel uniquement. À la clôture du tournoi, un rapport définitif est archivé et disponible pour l’administrateur.</div>';
    const rowsBox=$('#paymentDeskRows');
    const draw=()=>{
      const q=($('#paymentDeskSearch')?.value||'').trim().toLowerCase();
      const rows=all.filter(r=>(!r.is_substitute)&&(!q||String(r.player_name||'').toLowerCase().includes(q)));
      const visibleSubstitutes=substitutes.filter(r=>!q||String(r.player_name||'').toLowerCase().includes(q));
      rowsBox.innerHTML='';
      if(!rows.length&&!visibleSubstitutes.length){rowsBox.innerHTML='<p class="muted">Aucun joueur correspondant.</p>';}
      rows.forEach(r=>{
        const wait=r.registration_status==='waitlist';
        const withdrawn=r.registration_status==='late_withdrawal';
        const substitute=!!r.is_substitute;
        const paid=!!r.manual_paid_at;
        const d=document.createElement('div');d.className='player row';d.style.marginBottom='8px';d.style.gap='8px';d.style.flexWrap='wrap';if(withdrawn){d.style.opacity='.58';d.style.background='#f3f4f6'}
        const audit=paid&&r.manual_paid_collector_name?'<div class="muted" style="margin-top:3px">Saisi par '+esc(r.manual_paid_collector_name)+' • '+esc(fmtDateTime(r.manual_paid_at))+'</div>':'';
        const statusText=withdrawn?'⚠️ Désistement de dernière minute':(substitute?'🟠 Remplaçant':(wait?'⏳ Liste d’attente':'✅ Inscrit confirmé'));const withdrawalInfo=withdrawn?'<div class="muted" style="margin-top:3px">Retiré de la feuille active'+(r.withdrawal_note?' • '+esc(r.withdrawal_note):'')+'</div>':'';d.innerHTML='<span style="flex:1;min-width:170px"><b>'+esc(r.player_name||'Joueur')+'</b><div class="muted" style="margin-top:3px">'+statusText+(withdrawn?'':' • '+esc(paymentMoney(dueAtDesk(r))))+'</div>'+withdrawalInfo+audit+'</span><span class="guest-badge" style="background:'+(withdrawn?'#e5e7eb':(paid?'#e8f7ec':(wait?'#fff1d6':'#ffe9e7')))+';color:'+(withdrawn?'#4b5563':(paid?'#176a36':(wait?'#9a5b00':'#b3261e')))+'">'+(withdrawn?'DÉSISTEMENT':(paidOnline(r)?'PAYÉ EN LIGNE':paid?'PAYÉ SP':'À ENCAISSER'))+'</span>';
        if(!wait&&!withdrawn&&!paidOnline(r)){const b=document.createElement('button');b.className=paid?'danger':'primary';b.textContent=paid?'↩ Marquer non payé':'✅ Marquer payé';b.onclick=async()=>{const collector=ensureCollector();if(!collector)return;b.disabled=true;const {error}=await sb.rpc('payment_desk_set_paid_v2',{p_token:token,p_player_id:r.player_id,p_paid:!paid,p_collector_name:collector});if(error){b.disabled=false;return toast(error.message);}await loadDesk();};d.appendChild(b);}
        rowsBox.appendChild(d);
      });
      const subsBox=$('#paymentDeskSubstitutes');
      if(subsBox){subsBox.innerHTML='';visibleSubstitutes.forEach(r=>{const paid=!!r.manual_paid_at;const d=document.createElement('div');d.className='player row';d.style.marginBottom='8px';d.style.gap='8px';d.style.flexWrap='wrap';const audit=paid&&r.manual_paid_collector_name?'<div class="muted" style="margin-top:3px">Saisi par '+esc(r.manual_paid_collector_name)+' • '+esc(fmtDateTime(r.manual_paid_at))+'</div>':'';d.innerHTML='<span style="flex:1;min-width:170px"><b>'+esc(r.player_name||'Joueur')+'</b><div class="muted" style="margin-top:3px">🟠 Remplaçant • '+esc(paymentMoney(dueAtDesk(r)))+'</div>'+audit+'</span><span class="guest-badge" style="background:'+(paid?'#e8f7ec':'#ffe9e7')+';color:'+(paid?'#176a36':'#b3261e')+'">'+(paidOnline(r)?'PAYÉ EN LIGNE':paid?'PAYÉ SP':'À ENCAISSER')+'</span>';if(paidOnline(r)){subsBox.appendChild(d);return;}const b=document.createElement('button');b.className=paid?'danger':'primary';b.textContent=paid?'↩ Marquer non payé':'✅ Marquer payé';b.onclick=async()=>{const collector=ensureCollector();if(!collector)return;b.disabled=true;const {error}=await sb.rpc('payment_desk_set_paid_v2',{p_token:token,p_player_id:r.player_id,p_paid:!paid,p_collector_name:collector});if(error){b.disabled=false;return toast(error.message);}await loadDesk();};d.appendChild(b);subsBox.appendChild(d);});}
    };
    const walkBox=$('#paymentDeskWalkins');
    if(walkBox){walkBox.innerHTML='';walkins.forEach(r=>{const d=document.createElement('div');d.className='player row';d.style.marginBottom='8px';d.innerHTML='<span style="flex:1"><b>'+esc(r.player_name)+'</b><div class="muted">PAYÉ • '+esc(paymentMoney(r.amount_cents||price))+' • Saisi par '+esc(r.collector_name||'—')+' • '+esc(fmtDateTime(r.paid_at))+'</div></span><span class="guest-badge" style="background:#e8f7ec;color:#176a36">PAYÉ</span>';const del=document.createElement('button');del.className='danger';del.textContent='Retirer';del.onclick=async()=>{if(!confirm('Retirer '+r.player_name+' de la feuille de paiement ?'))return;const {error}=await sb.rpc('payment_desk_delete_walkin',{p_token:token,p_walkin_id:r.id});if(error)return toast(error.message);await loadDesk();};d.appendChild(del);walkBox.appendChild(d);});}
    $('#paymentDeskSearch').oninput=draw;
    $('#paymentDeskRefresh').onclick=loadDesk;
    $('#paymentDeskPrint').onclick=()=>paymentReportPrint(currentReport(),getCollector());
    $('#paymentDeskAddWalkin').onclick=async()=>{const collector=ensureCollector();if(!collector)return;const name=($('#paymentDeskWalkinName')?.value||'').trim();if(!name){toast('Indique le nom du joueur à ajouter.');return;}const btn=$('#paymentDeskAddWalkin');btn.disabled=true;const {error}=await sb.rpc('payment_desk_add_walkin',{p_token:token,p_player_name:name,p_collector_name:collector});if(error){btn.disabled=false;return toast(error.message);}await loadDesk();toast(name+' ajouté comme payé ✅');};
    const collectorInput=$('#paymentDeskCollector');const rememberBox=$('#paymentDeskRememberCollector');
    if(collectorInput)collectorInput.onchange=()=>saveCollector(collectorInput.value,!!rememberBox?.checked);
    if(rememberBox)rememberBox.onchange=()=>saveCollector(collectorInput?.value||'',rememberBox.checked);
    draw();
  }
  await loadDesk();
}

let publicBootState=null;
async function bootPublic(token){
  const key=String(token)+'|'+location.search;
  if(publicBootState?.key===key){
    if(publicBootState.loading)return publicBootState.loading;
    if(publicBootState.loaded)return;
  }
  const state={key,loaded:false,refresh:null};publicBootState=state;
  state.loading=loadPublicPage(token,state);
  try{
    state.loaded=(await state.loading)!==false;
    if(state.loaded)document.dispatchEvent(new Event('swe:public-page-ready'));
  }finally{state.loading=null;}
}
const realClient40=sb,realRegister40=registerWithCooler;
async function loadPublicPage(token,bootState){
  const testing=shortCodeFromUrl==='TEST22'&&!urlParams.get('public');
  const sb=testing?await fridayTest40(realClient40,window.__sweResolvedShortLink.tournament):realClient40;
  const registerWithCooler=testing?sb.rpc:realRegister40;
  S.publicMode=true;
  if(window.__sweResolvedShortLink){
    const r=window.__sweResolvedShortLink;
    // Inject resolved values into the in-memory URL parameter object only.
    // The browser address remains the original short URL (?s=...).
    if(r.tournament)urlParams.set('tournament',r.tournament);
    if(r.view)urlParams.set('view',r.view);
    if(r.league)urlParams.set('league',r.league);
  }
  if(!testing)sweRememberPublicRegistrationContext();
  // V40.02 — état global pour éviter qu'un ancien rafraîchissement public
  // reconstruise le formulaire d'inscription équipe après validation du code.
  window.__swePublicTeamEditing=false;
  if(window.__swePublicRegistrationInterval){
    clearInterval(window.__swePublicRegistrationInterval);
    window.__swePublicRegistrationInterval=null;
  }
  $('#auth').classList.add('hidden');
  $('#main').classList.add('hidden');
  $('#publicView').classList.remove('hidden');
  let parsed,registrationRevision=null;
  const initialTournament=swePublicParams().get('tournament');
  try{
    if(initialTournament){
      const {data,error}=await sb.rpc('get_public_registration_update_v1',{
        p_token:token,p_tournament_id:initialTournament,p_revision:null
      });
      if(error)throw error;
      parsed=data?.snapshot;
      registrationRevision=data?.revision;
    }else{
      const {data,error}=await sb.rpc('get_public_workspace_snapshot_v2',{p_token:token});
      if(error)throw error;
      parsed=data;
    }
    if(!parsed)throw new Error('Lien public invalide ou désactivé.');
  }catch(e){
    $('#publicWorkspaceName').textContent='Lien indisponible';
    $('#publicSeasonScorers').innerHTML='<p class="muted">'+esc(e.message||e)+'</p>';
    return false;
  }
  const P=parsed;
  let ratingGroupName='';
  let refreshSeasonRankings=()=>{};
  const pageParams=swePublicParams();
  const viewedTournament=pageParams.get('history')||pageParams.get('tournament');
  const viewedLeague=pageParams.get('league');
  window.swePageViewContext={page:pageParams.get('history')?'history':viewedTournament?'registration':viewedLeague?'league':'workspace',token,id:viewedTournament||viewedLeague||null};
  publishPublicAttendance(token,P);
  document.dispatchEvent(new Event('swe:page-view'));
  const publicThirdHalf=!!P.workspace?.third_half_enabled;
  $('#publicWorkspaceName').textContent=P.workspace?.name||'SWÉ TOURNAMENT 5/5';
  let previousMvp120=P.previous_mvp;
  let players=P.players||[],seasons=P.seasons||[],leagues=P.leagues||[],leaguePlayers=P.league_players||[],tournaments=(P.tournaments||[]).sort((a,b)=>String(b.tournament_date).localeCompare(String(a.tournament_date)));
  let teams=P.teams||[],teamPlayers=P.team_players||[],teamInvitations=P.team_player_invitations||[],matches=excludeUnplayedFixtures(P.matches||[],tournaments),goals=P.goals||[],matchAssignments=P.match_player_assignments||[];
  const publicPlayerRatingsEnabled=!!P.features?.player_ratings_enabled&&!!P.features?.top_player_enabled;
  const publicTeamReviewEnabled=!!P.features?.team_review_enabled;
  const publicTeamReviewStates=P.team_review_states||[];
  S.sportsComplexes=P.sports_complexes||[];
  S.sportsPitches=P.sports_pitches||[];
  let registrations=P.tournament_players||[];
  let tournamentGroupLevels=P.tournament_group_levels||[];
  const publicParamsTop=swePublicParams();
  const requestedPublicView=publicParamsTop.get('view')||'';
  const legacyMode=publicParamsTop.get('mode')||'';
  const leagueJoinId=publicParamsTop.get('league');
  const isLeagueRegistration=(requestedPublicView==='league')||(!requestedPublicView&&legacyMode==='league'&&leagueJoinId&&!publicParamsTop.get('tournament'));
  if(isLeagueRegistration&&leagueJoinId&&!publicParamsTop.get('tournament')){
    const league=leagues.find(l=>l.id===leagueJoinId);
    if(!league){
      $('#publicView').innerHTML='<header class="top"><h1><img src="./favicon.png?v=4100" class="brand-mark" alt="SWÉ">SWÉ TOURNAMENT 5/5</h1></header><div class="card"><p>Ligue introuvable.</p></div>';return;
    }

    const groupMembers=players.filter(p=>p.active&&p.is_group_member!==false).sort((a,b)=>String(a.name).localeCompare(String(b.name)));
    const confirmedIds=new Set(leaguePlayers.filter(lp=>lp.league_id===league.id&&lp.status==='confirmed').map(lp=>lp.player_id));
    const confirmedMembers=players.filter(p=>p.active&&confirmedIds.has(p.id)).sort((a,b)=>String(a.name).localeCompare(String(b.name)));

    // Une Ligue = une succession de Swés. Chaque Swé de Ligue correspond à UN match long (~60 min).
    // Les statistiques ci-dessous ne prennent que les Swés rattachés à CETTE Ligue.
    const leagueSessions=tournaments
      .filter(t=>t.format==='league'&&t.league_id===league.id)
      .sort((a,b)=>String(a.tournament_date).localeCompare(String(b.tournament_date)));
    const leagueTournamentIds=new Set(leagueSessions.map(t=>t.id));
    const leagueMatches=matches
      .filter(m=>leagueTournamentIds.has(m.tournament_id))
      .sort((a,b)=>{
        const ta=leagueSessions.find(t=>t.id===a.tournament_id),tb=leagueSessions.find(t=>t.id===b.tournament_id);
        return String(ta?.tournament_date||'').localeCompare(String(tb?.tournament_date||''))||(Number(a.match_order||0)-Number(b.match_order||0));
      });
    const leagueMatchIds=new Set(leagueMatches.map(m=>m.id));

    // Inclure tous les joueurs ayant réellement participé à la Ligue, y compris les "1ère fois".
    const leaguePlayerIds=new Set(confirmedIds);
    const leagueTeamIds=new Set();
    leagueMatches.forEach(m=>{leagueTeamIds.add(m.home_team_id);leagueTeamIds.add(m.away_team_id);});
    teamPlayers.filter(tp=>leagueTeamIds.has(tp.team_id)).forEach(tp=>leaguePlayerIds.add(tp.player_id));
    goals.filter(g=>leagueMatchIds.has(g.match_id)).forEach(g=>{
      if(g.scorer_player_id)leaguePlayerIds.add(g.scorer_player_id);
      if(g.assister_player_id)leaguePlayerIds.add(g.assister_player_id);
    });
    const leaguePeople=players.filter(p=>leaguePlayerIds.has(p.id));
    const leagueStats=new Map(leaguePeople.map(p=>[p.id,{id:p.id,name:p.name,g:0,a:0,w:0}]));

    goals.filter(g=>leagueMatchIds.has(g.match_id)).forEach(g=>{
      if(!g.is_own_goal&&leagueStats.has(g.scorer_player_id))leagueStats.get(g.scorer_player_id).g++;
      if(g.assister_player_id&&leagueStats.has(g.assister_player_id))leagueStats.get(g.assister_player_id).a++;
    });

    for(const m of leagueMatches.filter(m=>m.status==='finished')){
      const diff=m.home_score-m.away_score;
      for(const tp of teamPlayers.filter(tp=>[m.home_team_id,m.away_team_id].includes(tp.team_id))){
        const row=leagueStats.get(tp.player_id);if(!row)continue;
        const key=!diff?'n':(tp.team_id===m.home_team_id?diff:-diff)>0?'w':'d';
        row[key]=(row[key]||0)+1;
      }
    }
    let leagueScorers=[...leagueStats.values()].filter(x=>x.g>0).sort((a,b)=>b.g-a.g||b.a-a.a||a.name.localeCompare(b.name));
    let prevGoals=null,goalRank=0;
    leagueScorers=leagueScorers.map((x,i)=>{if(x.g!==prevGoals){goalRank=i+1;prevGoals=x.g}return {...x,rank:goalRank}});

    let leagueAssists=[...leagueStats.values()].filter(x=>x.a>0).sort((a,b)=>b.a-a.a||b.g-a.g||a.name.localeCompare(b.name));
    let prevAssists=null,assistRank=0;
    leagueAssists=leagueAssists.map((x,i)=>{if(x.a!==prevAssists){assistRank=i+1;prevAssists=x.a}return {...x,rank:assistRank}});

    const leagueWinners=[...leagueStats.values()].filter(x=>x.w||x.n||x.d).sort((a,b)=>b.w-a.w||a.name.localeCompare(b.name));
    const scorersHtml=leagueScorers.slice(0,10).map(x=>'<div class="rank"><b>'+x.rank+'</b><span>'+esc(x.name)+'</span><b class="right">'+x.g+' but'+(x.g>1?'s':'')+'</b></div>').join('')||'<p class="muted">Aucun but enregistré pour le moment.</p>';
    const assistsHtml=leagueAssists.slice(0,10).map(x=>'<div class="rank"><b>'+x.rank+'</b><span>'+esc(x.name)+'</span><b class="right">'+x.a+' passe'+(x.a>1?'s':'')+'</b></div>').join('')||'<p class="muted">Aucune passe enregistrée pour le moment.</p>';
    const winnersHtml=table66(leagueWinners.map(x=>({player_name:x.name,v:x.w,n:x.n||0,d:x.d||0})));

    const memberHtml=confirmedMembers.map((p,i)=>{
      const first=p.temporary_league_member&&p.league_origin_id===league.id;
      return '<div class="player row"><span style="flex:1"><b>'+esc(p.name)+'</b>'+(first?' <span class="guest-badge">🆕 1ère fois</span>':'')+'</span><span class="muted">#'+(i+1)+'</span></div>';
    }).join('')||'<p class="muted">Aucun membre inscrit pour le moment.</p>';

    const prizeHtml=league.prizes_enabled
      ? '<div class="card" style="background:linear-gradient(145deg,#fff8df,#fffdf5);border:1px solid #f4df9f"><h2 class="sectiontitle">🎁 Lots de la Ligue</h2>'+
        '<div class="muted" style="margin-bottom:8px">Des lots sont prévus pour le classement des buteurs.</div>'+
        '<div class="player">🥇 <b>1er buteur :</b> '+esc(league.prize_first||'Lot à définir ultérieurement')+'</div>'+
        '<div class="player">🥈 <b>2e buteur :</b> '+esc(league.prize_second||'Lot à définir ultérieurement')+'</div>'+
        '<div class="player">🥉 <b>3e buteur :</b> '+esc(league.prize_third||'Lot à définir ultérieurement')+'</div></div>'
      : '';

    // Dernier Swé de Ligue ayant effectivement un match : afficher UNIQUEMENT ses deux équipes.
    const sessionsWithMatch=leagueSessions.filter(s=>leagueMatches.some(m=>m.tournament_id===s.id));
    const latestLeagueSession=sessionsWithMatch.length?sessionsWithMatch[sessionsWithMatch.length-1]:null;
    const latestLeagueMatches=latestLeagueSession?leagueMatches.filter(m=>m.tournament_id===latestLeagueSession.id):[];
    // Le format attendu est 1 Swé = 1 match de 60 min. Si plusieurs anciens matchs existent, on montre le dernier enregistré.
    const latestLeagueMatch=latestLeagueMatches.length?latestLeagueMatches[latestLeagueMatches.length-1]:null;

    let latestSweHtml='';
    if(latestLeagueSession&&latestLeagueMatch){
      const home=teams.find(t=>t.id===latestLeagueMatch.home_team_id);
      const away=teams.find(t=>t.id===latestLeagueMatch.away_team_id);
      const involved=[home,away].filter(Boolean);
      const cards=involved.map(team=>{
        const members=teamPlayers.filter(tp=>tp.team_id===team.id).map(tp=>players.find(p=>p.id===tp.player_id)).filter(Boolean);
        const isWinner=Number(latestLeagueMatch.home_score||0)!==Number(latestLeagueMatch.away_score||0) &&
          ((Number(latestLeagueMatch.home_score||0)>Number(latestLeagueMatch.away_score||0)&&team.id===latestLeagueMatch.home_team_id)||
           (Number(latestLeagueMatch.away_score||0)>Number(latestLeagueMatch.home_score||0)&&team.id===latestLeagueMatch.away_team_id));
        return '<div class="public-team-card">'+
          '<div class="public-team-head"><div>'+(isWinner?'👑 ':'')+esc(team.name)+'</div>'+(isWinner?'<div class="public-team-shirt">🏆 Vainqueur du dernier Swé</div>':'')+'</div>'+
          '<div class="public-team-players">'+(members.map(pl=>'<div class="public-team-player">'+esc(pl.name)+'</div>').join('')||'<div class="muted">Composition non enregistrée</div>')+'</div>'+
        '</div>';
      }).join('');
      const mg=goals.filter(g=>g.match_id===latestLeagueMatch.id);
      const goalLines=mg.map(g=>{
        const scorer=players.find(p=>p.id===g.scorer_player_id);
        const assister=g.assister_player_id?players.find(p=>p.id===g.assister_player_id):null;
        return '<div class="small" style="margin-top:5px">⚽ '+esc(scorer?.name||'?')+(assister?' <span class="muted">← passe '+esc(assister.name)+'</span>':'')+'</div>';
      }).join('');
      latestSweHtml=
        '<div class="card"><div class="row" style="justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap">'+
          '<div><h2 class="sectiontitle">🔥 Dernier Swé de Ligue</h2><div class="muted">'+esc(latestLeagueSession.name||latestLeagueSession.tournament_date)+' • '+esc(latestLeagueSession.tournament_date)+' • 1 match d’environ 60 min</div></div>'+
          '<span class="guest-badge">FORMAT LIGUE</span>'+
        '</div>'+
        '<div class="player" style="margin-top:10px"><div class="row" style="justify-content:space-between;gap:8px"><b>'+esc(home?.name||'Équipe A')+'</b><span class="score">'+Number(latestLeagueMatch.home_score||0)+' - '+Number(latestLeagueMatch.away_score||0)+'</span><b>'+esc(away?.name||'Équipe B')+'</b></div>'+(goalLines?'<div style="margin-top:8px">'+goalLines+'</div>':'')+'</div>'+
        '<h3 style="margin-top:15px">👥 Les équipes qui se sont affrontées</h3><div id="publicLeagueLastTeams" style="display:flex;gap:12px;overflow-x:auto;padding:4px 2px 10px">'+cards+'</div>'+
        '</div>';
    }else{
      latestSweHtml='<div class="card" style="background:#f8fbf9"><h2 class="sectiontitle">🔥 Dernier Swé de Ligue</h2><p class="muted">Aucun match de Ligue n’a encore été enregistré.</p></div>';
    }

    $('#publicView').innerHTML=
      '<header class="top"><h1>🏁 '+esc(league.name)+'</h1><div class="public-sub">SWÉ TOURNAMENT 5/5 • Ligue • 1 Swé = 1 match d’environ 60 min</div></header>'+
      '<div class="card"><h2 class="sectiontitle">📅 Saison de la Ligue</h2><div class="player"><b>Début :</b> '+esc(league.starts_on)+'</div><div class="player"><b>Fin :</b> '+esc(league.ends_on||'Non définie')+'</div><div class="muted" style="margin-top:8px">Contrairement au format Tournoi (environ 5 à 8 matchs sur 2h), un Swé de Ligue correspond à un seul match long d’environ 60 minutes.</div></div>'+
      '<div class="grid g3">'+
        '<div class="card"><h2 class="sectiontitle">⚽ Meilleurs buteurs</h2>'+scorersHtml+'</div>'+
        '<div class="card"><h2 class="sectiontitle">🎯 Meilleurs passeurs</h2>'+assistsHtml+'</div>'+
        '<div class="card"><h2 class="sectiontitle">Classement individuel</h2>'+table66(winners.map(x=>({player_name:x.name,v:x.w,n:x.n||0,d:x.d||0})))+'</div>'+
      '</div>'+
      latestSweHtml+
      prizeHtml+
      '<div class="card"><h2 class="sectiontitle">Rejoindre la Ligue</h2><p class="muted">Si tu es déjà membre du groupe, sélectionne ton nom. Sinon, l’option « 1ère fois » reste disponible uniquement pour l’inscription à la Ligue.</p>'+
      '<select id="publicLeaguePlayer"><option value="">Choisis ton nom</option>'+groupMembers.map(p=>'<option value="'+p.id+'">'+esc(p.name)+(confirmedIds.has(p.id)?' • déjà inscrit':'')+'</option>').join('')+'</select>'+
      '<div class="space"></div><div class="row"><button id="publicLeagueJoin" class="primary">Je rejoins la Ligue</button><button id="publicLeagueLeave">Me retirer</button></div><div id="publicLeagueStatus" class="muted" style="margin-top:8px"></div>'+
      '<div class="player" style="margin-top:14px;background:#f8fbf9"><b>🆕 Première fois avec le groupe ?</b><div class="muted" style="margin:5px 0 8px">Entre ton nom pour t’inscrire à cette Ligue. Tu pourras participer aux prochains Swés de Ligue.</div><input id="publicNewLeaguePlayerName" maxlength="60" placeholder="Ton prénom / nom"><div class="space"></div><button id="publicNewLeagueJoin" class="primary">M’inscrire pour cette Ligue</button><div id="publicNewLeagueStatus" class="muted" style="margin-top:8px"></div></div></div>'+
      '<div class="card"><h2 class="sectiontitle">👥 Membres de la Ligue ('+confirmedMembers.length+')</h2><div class="readonly-note" style="margin-bottom:10px"><b>Attention :</b> cette liste correspond aux membres de la Ligue. Elle ne signifie pas qu’ils participent au prochain Swé. Chaque Swé nécessite une inscription séparée.</div><div id="publicLeagueMembers">'+memberHtml+'</div></div>';

    $('#publicLeagueJoin').onclick=async()=>{
      const pid=$('#publicLeaguePlayer').value;
      if(!pid)return $('#publicLeagueStatus').textContent='Choisis ton nom.';
      const {error}=await sb.rpc('public_league_registration',{p_token:token,p_league_id:league.id,p_player_id:pid,p_action:'join'});
      if(error)return $('#publicLeagueStatus').textContent=error.message;
      $('#publicLeagueStatus').textContent='🟢 Participation à la Ligue confirmée !';
      setTimeout(()=>location.reload(),500);
    };
    $('#publicLeagueLeave').onclick=async()=>{
      const pid=$('#publicLeaguePlayer').value;
      if(!pid)return $('#publicLeagueStatus').textContent='Choisis ton nom.';
      const {error}=await sb.rpc('public_league_registration',{p_token:token,p_league_id:league.id,p_player_id:pid,p_action:'leave'});
      if(error)return $('#publicLeagueStatus').textContent=error.message;
      $('#publicLeagueStatus').textContent='Inscription retirée.';
      setTimeout(()=>location.reload(),500);
    };
    $('#publicNewLeagueJoin').onclick=async()=>{
      const name=$('#publicNewLeaguePlayerName').value.trim();

      if(!name)return $('#publicNewLeagueStatus').textContent='Entre ton nom.';
      const b=$('#publicNewLeagueJoin');b.disabled=true;
      const {error}=await sb.rpc('public_register_new_league_player',{p_token:token,p_league_id:league.id,p_name:name});
      b.disabled=false;
      if(error)return $('#publicNewLeagueStatus').textContent=error.message;
      $('#publicNewLeagueStatus').textContent='🟢 Inscription confirmée ! Ton nom est ajouté aux membres de cette Ligue pour la saison.';
      setTimeout(()=>location.reload(),600);
    };
    return;
  }

  const historyId=swePublicParams().get('history');
  if(historyId){
    // The shared registration link is never modified. We only remember its context locally
    // so every "Retour" from history returns to the exact tournament / Swé that opened it.

    const ht=tournaments.find(x=>x.id===historyId);
    if(!ht){
      $('#publicView').innerHTML='<header class="top"><h1><img src="./favicon.png?v=4100" class="brand-mark" alt="SWÉ">SWÉ TOURNAMENT 5/5</h1></header><div class="card"><p>Tournoi introuvable.</p><button id="backPublic" style="white-space:normal">← Retour à l’inscription</button></div>';
      $('#backPublic').onclick=()=>location.href=publicHistoryBackUrl(token);
      return;
    }
    const tteams=teams.filter(x=>x.tournament_id===ht.id);
    const allHistoryMatches=matches.filter(x=>x.tournament_id===ht.id);
    const tmatches=allHistoryMatches.filter(m=>m.status==='finished').sort((a,b)=>(a.match_order||0)-(b.match_order||0));
    const mids=new Set(tmatches.map(m=>m.id));
    const tgoals=goals.filter(g=>mids.has(g.match_id));
    const tmap2=new Map(tteams.map(x=>[x.id,x.name]));
    const pmap2=new Map(players.map(x=>[x.id,x]));
    const standings=tteams.map(x=>({id:x.id,name:x.name,color:x.color,mj:0,v:0,n:0,d:0,bp:0,bc:0,pts:0}));
    const sm=new Map(standings.map(x=>[x.id,x]));
    const kingScoring=globalThis.SWEKingScoring.create(ht,allHistoryMatches);
    tmatches.forEach(m=>{
      const a=sm.get(m.home_team_id),z=sm.get(m.away_team_id);if(!a||!z)return;
      a.mj++;z.mj++;a.bp+=m.home_score;a.bc+=m.away_score;z.bp+=m.away_score;z.bc+=m.home_score;
      const winner=kingScoring.winner(m),points=kingScoring.victoryPoints(m);
      if(winner===m.home_team_id){a.v++;z.d++;a.pts+=points}else if(winner===m.away_team_id){z.v++;a.d++;z.pts+=points}else{a.n++;z.n++;a.pts++;z.pts++}
    });
    standings.sort((a,z)=>z.pts-a.pts||(z.bp-z.bc)-(a.bp-a.bc)||z.bp-a.bp||a.name.localeCompare(z.name,'fr'));
    const teamRows=standings.map((x,i)=>'<div class="rank history-ranking-row"><b>'+(i+1)+'</b><span class="history-ranking-team-cell">'+historyRankingTeamLabel(x)+'<span class="muted history-ranking-team-meta">('+x.mj+' MJ • '+(x.bp-x.bc>=0?'+':'')+(x.bp-x.bc)+')</span></span><b class="right">'+x.pts+' pts</b></div>').join('');
    const stats=new Map(players.map(x=>[x.id,{id:x.id,name:x.name,g:0,a:0,guest:x.is_group_member===false,guest_of:x.guest_of_player_id}]));
    tgoals.forEach(g=>{if(!g.is_own_goal&&stats.has(g.scorer_player_id))stats.get(g.scorer_player_id).g++;if(g.assister_player_id&&stats.has(g.assister_player_id))stats.get(g.assister_player_id).a++});
    let scor=[...stats.values()].filter(x=>x.g).sort((a,z)=>z.g-a.g||a.name.localeCompare(z.name));
    let prev=null,rank=0;scor=scor.map((x,i)=>{if(x.g!==prev){rank=i+1;prev=x.g}return {...x,rank}});
    let ass=[...stats.values()].filter(x=>x.a).sort((a,z)=>z.a-a.a||a.name.localeCompare(z.name));
    let ap=null,ar=0;ass=ass.map((x,i)=>{if(x.a!==ap){ar=i+1;ap=x.a}return {...x,rank:ar}});
    const historyRankRows=(arr,type,expanded=false)=>{
      const visible=expanded?arr:arr.slice(0,10);
      return visible.map((x,i)=>{
        const right=type==='g'?(x.g+' but'+(x.g>1?'s':'')):type==='a'?(x.a+' passe'+(x.a>1?'s':'')):('⭐ '+x.avg.toFixed(1));
        const pos=type==='top'?(i===0?'👑':(i+1)):x.rank;
        const extra=type==='top'?'<div class="muted">'+x.matches+' match'+(x.matches>1?'s':'')+' • ⚽ '+x.g+' • 🎯 '+x.a+'</div>':'';
        return '<div class="rank '+(x.guest?'guest-row':'')+'"><b>'+pos+'</b><span><b>'+esc(x.name)+'</b>'+(x.guest?' <span class="guest-badge">Invité</span>':'')+''+extra+'</span><b class="right">'+right+'</b></div>';
      }).join('');
    };
    const historyMvp=publicPlayerRatingsEnabled&&window.SWETournamentMVP?window.SWETournamentMVP.render({tournament:ht,matches:allHistoryMatches,goals:goals.filter(g=>allHistoryMatches.some(m=>m.id===g.match_id)),assignments:matchAssignments,players,teams:tteams}):'';
    const matchRows=tmatches.map((m,i)=>{
      const mg=tgoals.filter(g=>g.match_id===m.id);
      const goalBlock=(teamId)=>{
        const rows=mg.filter(g=>String(g.team_id)===String(teamId)).map(g=>{
          const sc=pmap2.get(g.scorer_player_id),as=g.assister_player_id?pmap2.get(g.assister_player_id):null;
          return '<div class="small" style="margin-top:5px">⚽ '+(g.is_own_goal?'<span class="swe-csc-badge" title="But contre son camp">CSC</span> ':'')+esc(sc?.name||'?')+(g.is_own_goal?' <span class="muted">• but pour l’équipe adverse</span>':(as?' <span class="muted">← '+esc(as.name)+'</span>':''))+'</div>';
        }).join('');
        return rows||'<div class="small muted" style="margin-top:5px">Aucun buteur</div>';
      };
      const rated=publicPlayerRatingsEnabled&&(!window.SWERatingV2?.v2(m)||m.status==='finished')?matchAssignments.filter(a=>a.match_id===m.id&&a.team_id).map(a=>{
        const pl=pmap2.get(a.player_id),rr=ratingForMatchPlayer(m,a.player_id,a.team_id,tgoals);
        return rr&&pl?{name:pl.name,r:rr.rating,team:a.team_id}:null;
      }).filter(Boolean):[];
      const best= rated.length?Math.max(...rated.map(x=>x.r)):null;
      const noteCol=(teamId)=>{
        const rows=rated.filter(x=>String(x.team)===String(teamId)).sort((a,b)=>b.r-a.r||a.name.localeCompare(b.name));
        return rows.map(n=>'<div class="small" style="padding:4px 0">'+(n.r===best?'⭐ ':'')+esc(n.name)+' <b style="float:right">'+n.r.toFixed(1)+'/10</b></div>').join('')||'<div class="small muted">Aucune note</div>';
      };
      const notesHtml=publicPlayerRatingsEnabled?'<div class="notes-columns" style="margin-top:10px">'+
        '<div class="player notes-column" style="margin:0"><b>'+esc(tmap2.get(m.home_team_id)||'?')+'</b>'+noteCol(m.home_team_id)+'</div>'+
        '<div class="player notes-column" style="margin:0"><b>'+esc(tmap2.get(m.away_team_id)||'?')+'</b>'+noteCol(m.away_team_id)+'</div>'+
        '</div>':'';
      return '<div class="player"><div class="muted">Match '+(i+1)+(m.pitch?' • '+esc(m.pitch):'')+'</div>'+
        '<div class="history-scoreline" style="margin-top:6px">'+
          historyTeamName116(m,'home',tmap2.get(m.home_team_id))+
          '<div class="score">'+m.home_score+' - '+m.away_score+'</div>'+
          historyTeamName116(m,'away',tmap2.get(m.away_team_id))+
          '<div class="history-goals home">'+goalBlock(m.home_team_id)+'</div>'+
          '<div class="history-goals away">'+goalBlock(m.away_team_id)+'</div>'+
        '</div>'+(publicPlayerRatingsEnabled?(window.SWERatingV2?.cleanSheetHtml(m,matchAssignments,players,tteams)||''):'')+(notesHtml?'<details class="archive-match-notes"><summary>Notes des joueurs</summary>'+notesHtml+'</details>':'')+'</div>';
    }).join('');
    const teamsRows=archiveTeamGrid(tteams,teamPlayers,players,standings,!tournamentInterrupted(ht)&&tmatches.some(m=>m.status==='finished'));
    $('#publicView').innerHTML=
      '<header class="top"><div class="row" style="justify-content:space-between"><div><h1>⚽ '+esc(ht.name||'SWÉ TOURNAMENT 5/5')+'</h1><div class="public-sub">'+ht.tournament_date+' • Historique</div></div><button id="backPublic" style="white-space:normal">← Retour à l’inscription</button></div></header>'+
      historyMvp+
      '<div class="card archive-roster-section"><h2 class="sectiontitle">👥 Composition des équipes</h2>'+ (teamsRows||'<p class="muted">Aucune équipe.</p>') +'</div>'+
      '<div class="card"><h2 class="sectiontitle">'+(tournamentInterrupted(ht)?'Classement partiel · Aucun vainqueur':'🏆 Classement final')+'</h2>'+ (teamRows||'<p class="muted">Aucun classement.</p>') +'</div>'+
      '<div class="grid g2"><div class="card"><h2 class="sectiontitle">⚽ Buteurs</h2><div id="historyScorersBox">'+(historyRankRows(scor,'g')||'<p class="muted">Aucun buteur.</p>')+'</div>'+(scor.length>10?'<button id="historyToggleScorers" style="margin-top:10px">Développer</button>':'')+'</div>'+
      '<div class="card"><h2 class="sectiontitle">🎯 Passeurs</h2><div id="historyAssistsBox">'+(historyRankRows(ass,'a')||'<p class="muted">Aucun passeur.</p>')+'</div>'+(ass.length>10?'<button id="historyToggleAssists" style="margin-top:10px">Développer</button>':'')+'</div></div>'+
      '<div class="card"><h2 class="sectiontitle">📋 Résultats & notes</h2>'+ (matchRows||'<p class="muted">Aucun match.</p>') +'</div>';
    let histScExpanded=false,histAssExpanded=false;
    if($('#historyToggleScorers'))$('#historyToggleScorers').onclick=()=>{histScExpanded=!histScExpanded;$('#historyScorersBox').innerHTML=historyRankRows(scor,'g',histScExpanded);$('#historyToggleScorers').textContent=histScExpanded?'Réduire':'Développer';};
    if($('#historyToggleAssists'))$('#historyToggleAssists').onclick=()=>{histAssExpanded=!histAssExpanded;$('#historyAssistsBox').innerHTML=historyRankRows(ass,'a',histAssExpanded);$('#historyToggleAssists').textContent=histAssExpanded?'Réduire':'Développer';};
    $('#backPublic').onclick=()=>location.href=publicHistoryBackUrl(token);
    return;
  }
  const openTours=[...tournaments].filter(t=>t.status!=='finished'&&t.registration_open).sort((a,b)=>String(a.tournament_date).localeCompare(String(b.tournament_date)));
  const publicParams=swePublicParams();
  const requestedTournament=publicParams.get('tournament');
  const requestedView=publicParams.get('view')||'';
  const requestedMode=publicParams.get('mode')||'';
  const wantsLeagueSession=requestedView==='league-session'||(!requestedView&&requestedMode==='league_session');
  const wantsTournament=requestedView==='tournament'||(!requestedView&&requestedMode==='tournament');
  const modeMatches=t=>wantsLeagueSession?t.format==='league':(wantsTournament?t.format!=='league':true);
  const genericPublicEntry=!requestedTournament&&!requestedView&&!requestedMode&&!publicParams.get('league')&&!publicParams.get('history');
  // The public home can open the registration flow when one tournament is available.
  // When several tournaments are open, first require an explicit tournament choice.
  const consultationOnly=genericPublicEntry&&openTours.length!==1;
  let regTour=null;
  if(requestedTournament){
    regTour=tournaments.find(t=>t.id===requestedTournament&&modeMatches(t))||null;
  }else if(genericPublicEntry&&openTours.length===1){
    regTour=openTours[0];
  }else if(!consultationOnly&&(wantsLeagueSession||wantsTournament)){
    regTour=openTours.find(modeMatches)||null;
  }
  const newSheet=regTour&&regTour.format!=='league'&&!['finished','cancelled','canceled'].includes(regTour.status)&&
    regTour.tournament_date>=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Martinique'}).format(new Date());
  const liveSheet=!testing&&newSheet?{
    get tournament(){return regTour},
    get players(){return players},
    get tournament_players(){return registrations.filter(r=>r.tournament_id===regTour.id)},
    canPay(){return regTour.registration_open&&regTour.status!=='finished'&&regTour.entry_fee_cents>0&&regTour.admin_payment_link_enabled&&regTour.admin_payment_provider==='Revolut'&&/^https:\/\/revolut\.me\/[a-zA-Z0-9_-]+\/?$/.test(regTour.admin_payment_link)},
    async save(pid,guests,mode,extra,fee,link){
      if(!revolutChoices(regTour).includes(extra)||fee!==Number(regTour.entry_fee_cents||0)||link!==regTour.admin_payment_link)throw Error('Les options de paiement ont changé. Ferme puis rouvre le paiement.');
      const {error,data}=await sb.rpc('friday_choices56',{p_token:token,p_tournament:regTour.id,p_host:pid,p_guests:guests,p_mode:mode,p_extra:extra,p_fee:fee,p_link:link});
      if(error||!data)throw Error(error?.message||'Choix non enregistré');
    }
  }:null;
  function publishPublicCompositionContext(){
    window.__swePublicCompositionContext={token,tournament:regTour,tournaments,teams,teamPlayers,teamInvitations,players,registrations,paymentBadge:publicRegistrationPaidBadge};
    document.dispatchEvent(new Event('swe:public-composition-ready'));
  }
  publishPublicCompositionContext();
  const regBox=$('#publicRegistration');
  let registrationPresentation=null;
  let registrationCoorganizers=[],registrationRatingWindows=[],registrationIsCoorganizer=false,registrationIsAdmin=false,registrationPersonalInstruction='';
  let presentationMetadataAt=0;
  async function loadPresentationMetadata(){
    if(!regTour||regTour.format==='league'||Date.now()-presentationMetadataAt<30000)return;
    presentationMetadataAt=Date.now();
    const session=await sb.auth.getSession();
    registrationIsCoorganizer=false;registrationIsAdmin=false;registrationCoorganizers=[];registrationRatingWindows=[];registrationPersonalInstruction='';
    if(!session.data?.session){registrationPresentation?.update();return;}
    const {data,error}=await sb.rpc('get_my_tournament_presentation_v1',{p_tournament_id:regTour.id});
    if(error||!data){registrationPresentation?.update();return;}
    registrationIsCoorganizer=data.is_coorganizer===true;registrationIsAdmin=data.is_admin===true;
    registrationPersonalInstruction=String(data.personal_instructions||'').trim();
    registrationCoorganizers=data.is_coorganizer&&data.my_player_id?[data.my_player_id]:[];registrationRatingWindows=data.tournament_rating_windows||[];
    registrationPresentation?.update();
  }
  if(requestedTournament&&!regTour){
    $('#publicView').innerHTML='<header class="top"><h1><img src="./favicon.png?v=4100" class="brand-mark" alt="SWÉ">SWÉ TOURNAMENT 5/5</h1></header><div class="card"><h2 class="sectiontitle">Lien d’inscription indisponible</h2><p class="muted">Ce lien ne correspond pas à une inscription ouverte, ou le type de compétition ne correspond pas au lien généré. Aucun autre tournoi ni aucune Ligue ne sera affiché à sa place.</p></div>';
    return;
  }

  // V40.02 — informations utiles visibles dès la première page, avant le choix solo/équipe.
  function renderPublicQuickStats(){
    const box=$('#publicQuickStats');
    if(!box)return;
    if(!regTour){box.innerHTML='';return;}
    const activeRegs=registrations.filter(r=>r.tournament_id===regTour.id&&r.present);
    const confirmed=activeRegs.filter(r=>r.registration_status!=='waitlist').length;
    const waiting=activeRegs.filter(r=>r.registration_status==='waitlist').length;
    const substitutes=activeRegs.filter(r=>r.registration_status!=='waitlist'&&r.is_substitute).length;
    const maxPlayers=Number(regTour.max_players||35);
    const remaining=Math.max(0,maxPlayers-confirmed);
    const fee=(Number(regTour.entry_fee_cents||0)/100).toLocaleString('fr-FR',{minimumFractionDigits:Number(regTour.entry_fee_cents||0)%100?2:0,maximumFractionDigits:2});
    let deadline='À préciser';
    if(regTour.registration_deadline){
      const d=new Date(regTour.registration_deadline);
      if(!Number.isNaN(d.getTime())) deadline=d.toLocaleString('fr-FR',{weekday:'short',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).replace(',', ' •');
    }
    const item=(icon,label,value,extra='')=>'<div class="player" style="margin:0;background:#fbfaf6;border:1px solid #eadfca;min-height:74px"><div class="muted" style="font-size:.78rem">'+icon+' '+label+'</div><div style="font-size:1.08rem;font-weight:900;margin-top:3px">'+value+'</div>'+(extra?'<div class="muted" style="font-size:.75rem;margin-top:2px">'+extra+'</div>':'')+'</div>';
    setStableHtml(box,
      item('👥','Inscrits',activeRegs.length+' / '+maxPlayers,(substitutes?substitutes+' remplaçant'+(substitutes>1?'s':''):'')+(waiting?(substitutes?' • ':'')+waiting+' en attente':''))+
      item('🎟️','Places restantes',Math.max(0,maxPlayers-activeRegs.length),activeRegs.length>=maxPlayers?'Complet — liste d’attente':'')+
      (()=>{
        const gl=tournamentGroupLevels.find(x=>String(x.tournament_id)===String(regTour.id));
        const score=gl&&Number.isFinite(Number(gl.avg_rating))?Number(gl.avg_rating):null;
        const label=score===null?'En cours d’évaluation':(score<1.5?'À renforcer':score<2.5?'Moyen':score<3.5?'Bon':score<4.5?'Très bon':'Excellent');
        return item('⚡','Niveau du groupe',score===null?label:((score*2).toFixed(1).replace('.',',')+' / 10 — '+label),'Généré automatiquement en fonction du niveau des joueurs du groupe.');
      })()+
      item('📅','Rendez-vous',esc(regTour.tournament_date||'À préciser')+(regTour.start_time?' • '+esc(String(regTour.start_time).slice(0,5)):''),esc(regTour.venue||'Terrain à préciser'))+
      item('⏳','Fin des inscriptions',esc(deadline))+
      item('💶','Participation',fee+' €','par joueur'));
  }
  renderPublicQuickStats();

  function publicGuestLabel(pl){
    if(!pl)return '';
    if(pl.is_group_member!==false)return 'Membre du groupe';
    const host=players.find(x=>x.id===pl.guest_of_player_id);
    return host?'Invité de '+host.name:'Invité';
  }
  function isFirstTimePublicPlayer(playerId,tournamentId){
    if(regTour?.format!=='league')return false;
    const pl=players.find(x=>x.id===playerId);
    if(!pl||pl.is_group_member!==false)return false;
    return !registrations.some(r=>r.player_id===playerId&&r.tournament_id!==tournamentId&&r.present);
  }

  function publicRegistrationSummaryHtml(){
    if(!regTour)return '';
    const regs=registrations.filter(r=>r.tournament_id===regTour.id&&r.present&&r.registration_status!=='waitlist');
    const maxPlayers=Number(regTour.max_players||20);
    const remainingGlobal=Math.max(0,maxPlayers-regs.length);
    const tourTeams=teams.filter(t=>t.tournament_id===regTour.id);
    const ids=new Set(tourTeams.map(t=>t.id));
    const tpRows=teamPlayers.filter(tp=>ids.has(tp.team_id));
    const assigned=new Set(tpRows.map(tp=>tp.player_id));
    const pmap=new Map(players.map(pl=>[pl.id,pl]));
    const regMap=new Map(regs.map(r=>[r.player_id,r]));

    const guestText=r=>{
      const pl=pmap.get(r?.player_id);
      if(pl?.is_group_member!==false)return 'Membre du groupe';
      const hostId=r?.registered_by_player_id||pl?.guest_of_player_id||null;
      const host=hostId?pmap.get(hostId):null;
      return host?'Invité de '+host.name:'Invité';
    };
    const colorInfo=team=>{
      const hex=String(team?.color||'#64748b').toLowerCase();
      const names={'#111827':'Noir','#2563eb':'Bleu','#f8fafc':'Blanc','#dc2626':'Rouge','#16a34a':'Vert','#eab308':'Jaune','#f97316':'Orange','#7c3aed':'Violet','#ec4899':'Rose','#78350f':'Marron','#64748b':'Gris'};
      return {hex,label:names[hex]||'Couleur personnalisée'};
    };

    const free=regs.filter(r=>!assigned.has(r.player_id));
    const freeHtml=free.length
      ? free.map(r=>{
          const pl=pmap.get(r.player_id);
          const guest=guestText(r);
          const pendingInvite=teamInvitations.find(i=>i.tournament_id===regTour.id&&String(i.player_id)===String(r.player_id)&&i.status==='pending');
          const pendingTeam=pendingInvite?tourTeams.find(t=>String(t.id)===String(pendingInvite.team_id)):null;
          const freeState=pendingTeam?'⏳ Proposition : '+pendingTeam.name:(r.is_substitute?(crownDedicatedReserves(regTour)?'🟠 Remplaçant attitré':'🟠 Remplaçant commun'):'🎲 Équipe aléatoire');
          const when=publicRegistrationDateTime(r.registered_at||r.created_at);
          return '<div class="player row" style="align-items:flex-start"><span style="flex:1">'+esc(pl?.name||'Joueur')+
            (guest?' <span class="guest-badge">'+esc(guest)+'</span>':'')+
            (when?'<div class="muted" style="margin-top:3px;font-size:12px">🕒 Inscrit le '+esc(when)+'</div>':'')+
            '</span><span class="muted" style="padding-top:2px">'+esc(freeState)+'</span></div>';
        }).join('')
      : '<p class="muted">Aucun joueur en équipe aléatoire.</p>';

    const teamsHtml=tourTeams.length
      ? tourTeams.map(team=>{
          const rows=tpRows.filter(tp=>tp.team_id===team.id);
          const color=colorInfo(team);
          const pendingRows=teamInvitations.filter(i=>i.tournament_id===regTour.id&&String(i.team_id)===String(team.id)&&i.status==='pending');
          const membersHtml=(rows.length||pendingRows.length)
            ? rows.map(tp=>{
                const pl=pmap.get(tp.player_id);
                const guest=guestText(regMap.get(tp.player_id));
                const reg=regMap.get(tp.player_id);
                const when=publicRegistrationDateTime(reg?.registered_at||reg?.created_at);
                return '<div style="margin-top:7px">✅ '+esc(pl?.name||'Joueur')+publicRegistrationPaidBadge(reg,team)+(guest?' <span class="guest-badge">'+esc(guest)+'</span>':'')+(when?'<div class="muted" style="margin:2px 0 0 22px;font-size:12px">🕒 Inscrit le '+esc(when)+'</div>':'')+'</div>';
              }).join('')+pendingRows.map(inv=>{
                const pl=pmap.get(inv.player_id);
                return '<div style="margin-top:4px">⏳ '+esc(pl?.name||'Joueur')+publicRegistrationPaidBadge(regMap.get(inv.player_id),team)+' <span class="muted">• en attente d’accord</span></div>';
              }).join('')
            : '<div class="muted" style="margin-top:5px">Aucun joueur</div>';
          return '<div class="player" style="margin-top:8px"><div class="row">'+
            '<span style="width:18px;height:18px;border-radius:50%;background:'+esc(color.hex)+';border:1px solid #cbd5e1;flex:0 0 auto"></span>'+
            '<b style="flex:1">'+esc(team.name||'Équipe')+'</b><span class="muted">'+rows.length+'/5 confirmé'+(rows.length>1?'s':'')+(pendingRows.length?' • '+pendingRows.length+' en attente':'')+'</span></div>'+
            '<div class="muted" style="margin-top:4px">Couleur : <b>'+esc(color.label)+'</b></div>'+membersHtml+'</div>';
        }).join('')
      : '<p class="muted">Aucune équipe composée.</p>';

    return '<div class="player" style="background:#eef8f2;border:1px solid #b7dfc4"><b>📊 '+regs.length+'/'+maxPlayers+' inscrits</b><div class="muted" style="margin-top:4px"><b>'+remainingGlobal+' place'+(remainingGlobal>1?'s':'')+' restante'+(remainingGlobal>1?'s':'')+'</b> avant d’atteindre la limite d’inscrits.</div></div>'+
           (free.length?'<div class="player" style="margin-top:10px;background:#f8fbf9"><b>👤 Joueurs en équipe aléatoire</b>'+freeHtml+'</div>':'')+
           (tourTeams.length?'<div class="player" style="margin-top:10px;background:#f8fbff"><b>👥 Équipes déjà composées</b>'+teamsHtml+'</div>':'');
  }

  function addGuestLevelField(input){
    if(!input || input.nextElementSibling?.hasAttribute('data-guest-level-field'))return;
    const label=document.createElement('label');
    label.dataset.guestLevelField='';
    label.textContent='Niveau estimé de cet invité (sur 10)';
    const select=document.createElement('select');
    select.add(new Option('Choisir son niveau',''));
    for(let half=2;half<=20;half++){
      const level=half/2;
      select.add(new Option(level.toLocaleString('fr-FR')+' / 10',String(level)));
    }
    label.appendChild(select);
    input.after(label);
  }

  function publicRegistrationDateTime(value){
    if(!value)return '';
    try{
      return new Date(value).toLocaleString('fr-FR',{timeZone:'America/Martinique',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
    }catch(e){return ''}
  }

  function publicRegistrationPaidBadge(row,team){
    if(!row||row.registration_status==='cancelled')return '';
    // A selected method is not a receipt. A confirmed manual or online payment always wins.
    const badge=(kind,label,description)=>' <span class="guest-badge swe-payment-'+kind+'117" data-payment-state="'+kind+'" title="'+description+'" aria-label="'+description+'">'+label+'</span>';
    if(testing&&row.online_paid)return badge('confirmed','✓ Paiement simulé','Paiement simulé confirmé');
    if(row.online_paid)return badge('confirmed','✓ Payé en ligne','Paiement en ligne confirmé');
    if(row.manual_paid_at)return badge('confirmed',row.payment_preference==='onsite'?'✓ Payé SP':'✓ Payé',row.payment_preference==='onsite'?'Paiement sur place encaissé':'Paiement validé par l’administrateur');
    if((testing||liveSheet?.canPay())&&!row.payment_preference)return '';
    const onsiteByDefault=row.payment_preference==null&&row.present&&
      (row.registration_status||'confirmed')==='confirmed'&&regTour.status!=='finished'&&
      (Number(regTour.entry_fee_cents)>0||Number(regTour.onsite_entry_fee_cents)>0);
    if(row.payment_preference==='onsite'||onsiteByDefault)return badge('pending','À régler sur place','Encaissement en attente');
    if(row.payment_preference==='online')return badge('pending','En attente de validation','Paiement en ligne en attente de validation par l’administrateur');
    return team?.is_preformed&&Number(regTour.entry_fee_cents)>0?' <span class="guest-badge">Paiement à choisir</span>':'';
  }

  let context42={},request42=0,lastRosterRefresh42=0;
  async function refresh42(show=null){
    if(testing)return;
    const seq=++request42;
    try{
      const {data,error}=await sb.rpc('swe_roster42',{p_tournament:regTour.id,p_token:token,p_show:show});
      if(seq!==request42)return;
      if(error||!data)throw Error();
      lastRosterRefresh42=Date.now();
      if(JSON.stringify(context42)===JSON.stringify(data))return;
      context42=data;
      renderPublicRegistrationList();
    }catch{
      if(show!==null)alert('Modification non confirmée. Actualise la feuille pour vérifier.');
    }
  }
  function legend42(){
    const mine=context42.rows?.[context42.mine];
    return '<details id="legend42"'+($('#legend42')?.open?' open':'')+'><summary>Comprendre les badges</summary>'+
      '<div><b>Nouveau</b> · Aucun SWÉ terminé<br><b>1 ou 2 participations</b> · Historique de participation, sans notion de retour<br><b>Pilier du groupe</b> · Au moins 10 participations et 80 % de présence<br><b>Régulier</b> · Au moins 5 participations et 70 % de présence<br><b>Habitué</b> · Au moins 3 participations et 40 % de présence<br><b>Occasionnel</b> · Au moins 3 participations et moins de 40 % de présence<br>Le badge le plus élevé dont les conditions sont remplies est attribué automatiquement. Survole le badge (ou touche-le sur mobile) pour voir la présence sur les 10 derniers SWÉ, les participations et le nombre de matchs disputés. La <b>note en match</b> est distincte : moyenne des notes calculées sur les trois derniers SWÉ réellement joués. Sans match enregistré, la note de départ est 5/10. Une inscription confirmée ne compte pas encore dans l’assiduité.<br><b>Retour après une longue absence</b> · 60 jours ou plus depuis le dernier SWÉ réellement joué (ou la dernière présence historique si aucun match n’est enregistré)<br><b>Retour de blessure</b> · Affiché au choix du joueur<br><b>Pionnier</b> · Présent au premier SWÉ enregistré du groupe<br><b>Légende</b> · Plus de 50 matchs joués avec le groupe</div></details>'+
      (mine?'<button type="button" class="soft swe-injury-button103" id="back42" aria-pressed="'+(mine.back?'true':'false')+'">'+(mine.back?'Retirer le badge « Retour de blessure »':'Afficher mon retour de blessure')+'</button>':'');
  }
  // Chaque feuille partage la même réserve entre titulaires et liste d’attente.
  const messages43={
    legend:[
      ['Respé ba’w, Légann !','Ou sé an poto mitan !','Lonnè épi respé !','Ou sé an modèl ba nou !','Ou sé fyèrté ékip-la !','Gwo fòs ba’w, chanpyon !','Ou ja maké listwa SWÉ !','Chapo ba pou fidélité’w !','Ou ni an plas an lò isi !','Tout ékip-la ka salué’w !','An gran mèsi ba’w !','Ou sé an gran non adan SWÉ !'],
      ['Sé gras a moun kon’w SWÉ ka viv.','Ou ka ba tout ékip-la balan.','Fidélité’w sé an trézò.','Ou ka montré jenn-jwè ki chimen pou pran.','Lanmou’w pou balon ka sanblé nou.','Ou ka fè fanmi SWÉ grandi.','Chak fwa ou la, nou pli fò.','Ou ka pòté koulè nou bien wo.','Nou fiè jwé épi’w.','Sé moun kon’w ki ka fè machin-lan tounen.','Ou ka ba nouvo jwè anvi viré.','Ou ka fè tjè SWÉ bat.']
    ],
    back:[
      ['Sa ka fè nou plézi wè’w !','Bienvini ankò !','Mi souri-a viré !','Tout ékip-la kontan wè’w !','Fòs ba’w !','An bel jou pou nou !','Mi an bel nouvèl !','Bon ritou !','Fanmi SWÉ la épi’w !','Ou la, nou kontan !'],
      ['Pran tan’w.','Nou épi’w.','Dousman épi fòs.','Chak ti pa ka konté.','Jwé a ritm ou.','Pli bel bagay-la sé jwenn kò-nou ansanm.','Pwofité ti moman-tala.','Plézi avan tout bagay.','An ti pas, an gran souri.','Annou pran plézi ansanm.']
    ],
    first:[
      ['Bienvini an fanmi-an !','Mi an nouvo talan !','Premié SWÉ’w !','Nou kontan jwenn ou !','An nouvo paj ka ouvè !','Bienvini anlè téren-an !','Mi an nouvo konpè !','Jòdi-a sé jou’w !','Nou kontan ou la !','Premié randévou épi nou !'],
      ['Balon-an ka atann ou.','Annou fè dé ti pas.','Fè kò’w plézi.','An ti pon pou koumansé ?','Pa bliyé souri pou foto-a !','Ba nou an ti démo.','Annou fè filé-a tranblé.','Chwazi bò’w, annou alé !','Ki moun ki ké ba’w premié pas-la ?','An ti kontrol, épi hop !']
    ],
    return:[
      ['Mi moun-lan viré !','Nou té ka atann ou !','Ou viré, nou kontan !','Mi ki moun ki la !','Ou jwenn chimen téren-an !','Sa bon wè’w ankò !','Mi an bel sipriz !','Ou la ankò, konpè !','Nou té ka palé di’w !','Mi an ritou an fòs !'],
      ['Balon-an té ka mandé nouvèl ou.','Plas ou té la toujou.','Kranpon-an sòti an vakans.','Filé-a ja ka tranblé.','An ti pas pou fété sa !','Gadyen-an ja wè’w.','Téren-an té ka sonjé’w.','Nou gadé an ti pon ba’w.','Mizik-la pé koumansé.','Glasiè-a ka di’w bonjou !']
    ],
    regular:[
      ['Ou ja viré ?','Mi an vré fanatik !','Ankò an SWÉ !','Kranpon paré ?','Balon ka kriyé’w !','Mi konpè-a !','Jòdi-a nou ka jwé !','Ou pa ka raté sa !','Randévou pran !','Dépi ni balon, ou la !','Nou ansanm ankò !','Mi an bel jounen !'],
      ['An ti lob pou gadyen-an ?','Balon anlè tèt, mezi pran !','An kroché konsa ka kité tras fren !','An ti pon san péyaj, sa ka di’w ?','Pa mété balon-an anlè parking-lan !','An ti pon ka vini, séré janm-ou !','Gadé pou wè koté filé-a yé.','Ki moun ka fè premié pas-la ?','Fè soulié-a palé !','Pran an ti dlo ant dé drib.','Si ou maké, fò ou dansé !','Pa kité tout travay-la ba poto-a !','Glasiè-a pé atann tibren.','An ti pas ka fè gran bagay.','Annou fè siwawa !']
    ]
  };
  const president44=[
    'Forssa di tiraj-la fèt o aza. Mé aza-a ka kriyé’y « Présidan » ! 😂',
    'Machin-lan ka travay bien… jis lè Présidan-an ka di « lésé mwen wè sa » !',
    'Moboutou mandé an vòt. I genyen 35 a 0. Nou té 22 ! 😂',
    'Bukiele di tout moun lib chwazi… koulè chosèt-yo !',
    'Forssa pa ka chanjé rézilta. Sé rézilta-a ki ka chanjé lidé’y !',
    'Présidan-an lévé lanmen’y. Tout moun dakò. Ki té kèsion-an ? 😂',
    'Machin-lan mandé « Ès ou sé an robo ? » Forssa réponn « Non, sé mwen ki chèf ou ! »',
    'Moboutou di ni dé kandida. Forssa épi Présidan-an !',
    'Bukiele ba nou dwa palé. Mikwo-a kay limen apré match-la !',
    'Forssa di « Mwen pa touché ayen ! » Poutji souri-a cho konsa ? 😂',
    'Tiraj-la fèt an dirèk. Présidan-an té ja ni foto-a dépi yè !',
    'Lè Forssa ka pèd, menm kronomèt-la ka mandé si i pé siflé !',
    'Moboutou di manda’y ka fini dimanch. I pa di ki dimanch !',
    'Bukiele ouvè bwat a lidé-a. Sé li sèl ki ni laklé-a !',
    'Forssa mété machin-lan an mòd avion. Tout bon jwè ateri adan ékip-li !',
    'Présidan-an di « Dènié aksion ! » Sa ka fè twa kòné épi dé penalti !',
    'Yo mandé an tiraj san Forssa. Machin-lan di « Mot de passe ? » 😂',
    'Moboutou fè an sondaj. Ou ni lechwa ant « Wi » épi « Wi, Présidan » !',
    'Bukiele ka jwé an défans. Menm opozision-an pa ka pasé !',
    'Lè Forssa ka di « sé an ti bug », gadé bien ki ékip ou yé !'
  ];
  function draw43(s,gap,key,used,president=false,portrait=null){
    const category=s.games>50?'legend':s.back?'back':!s.n?'first':gap>=60?'return':'regular';
    const [heads,tails]=messages43[category];
    let hash=2166136261;
    for(const c of key)hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;
    const special=president?president44:portrait?.lines;
    if(special){
      for(let i=0;i<special.length;i++){
        const line=special[(hash+i)%special.length];
        if(!used.has(line)){used.set(line,1);return line}
      }
    }
    const size=heads.length*tails.length;
    let best=null,score=Infinity;
    for(let i=0;i<size;i++){
      const n=(hash+i)%size;
      const head=heads[n%heads.length],tail=tails[Math.floor(n/heads.length)];
      const line=head+' '+tail;
      if(used.has(line))continue;
      const penalty=(used.get(head)||0)+(used.get(tail)||0);
      if(penalty<score){best={line,head,tail};score=penalty}
      if(!score)break;
    }
    if(!best)return '';
    used.set(best.line,1);
    for(const part of [best.head,best.tail])used.set(part,(used.get(part)||0)+1);
    return best.line;
  }
  function fallback47(){
    const events=tournaments.filter(t=>t.status==='finished'&&t.tournament_date<regTour.tournament_date).sort((a,b)=>String(a.tournament_date).localeCompare(String(b.tournament_date))||String(a.id).localeCompare(String(b.id)));
    const dates=new Map(events.map(t=>[t.id,t.tournament_date]));
    const positions=new Map(events.map((t,i)=>[t.id,i]));
    const rows=new Map(), first=[...dates.values()].sort()[0];
    for(const r of registrations){
      if(!dates.has(r.tournament_id)||!r.present||['waitlist','cancelled'].includes(r.registration_status))continue;
      if(!rows.has(r.player_id))rows.set(r.player_id,{visits:new Set(),played:new Set()});
      const row=rows.get(r.player_id),date=dates.get(r.tournament_id);
      row.visits.add(r.tournament_id);
      row.n=row.visits.size;
      if(!row.last||row.last<date)row.last=date;
      if(date===first)row.pioneer=true;
    }
    for(const row of rows.values()){
      const visits=[...row.visits].map(id=>positions.get(id));
      row.recent_total=Math.min(10,events.length-Math.min(...visits));
      row.recent_played=visits.filter(i=>i>=events.length-10).length;
    }
    const games=new Map(matches.filter(m=>dates.has(m.tournament_id)&&m.status==='finished').map(m=>[m.id,m]));
    for(const a of matchAssignments){
      const row=rows.get(a.player_id),match=games.get(a.match_id);
      if(row&&match&&a.team_id&&[match.home_team_id,match.away_team_id].includes(a.team_id)){
        row.played.add(a.match_id);row.games=row.played.size;
        const day=dates.get(match.tournament_id);if(!row.last_played||row.last_played<day)row.last_played=day;
      }
    }
    return rows;
  }
  function matchRatingBadge103(story){
    if(!publicPlayerRatingsEnabled||!story||story.match_rating==null||!Number.isFinite(Number(story.match_rating)))return '';
    const games=Number(story.match_rating_games||0),swes=Number(story.match_rating_swes||0);
    const provisional=!games;
    const value=Number(story.match_rating).toLocaleString('fr-FR',{minimumFractionDigits:provisional?0:1,maximumFractionDigits:1});
    const label=provisional?'Note de départ':'Note en match';
    const detail=provisional?'Aucun match enregistré : 5/10 est une note de départ, pas une évaluation.':'Moyenne des notes de '+games+' match'+(games>1?'s':'')+(swes===1?' sur le dernier SWÉ réellement joué':' sur les '+swes+' derniers SWÉ réellement joués')+'. Calculée à partir des résultats, buts et passes ; aucune note privée.';
    return '<span class="swe-match-rating103'+(provisional?' provisional':'')+'" title="'+esc(detail)+'" aria-label="'+esc(label+' '+value+' sur 10. '+detail)+'"><span>'+label+'</span> <b>'+value+'/10</b></span>';
  }
  function badges42(pl,used,special,fallback,planned=false){
    const fromServer=context42.rows?.[pl.id];
    const s=testing?pl.story||{n:pl.n||0}:fromServer||fallback()?.get(pl.id)||{n:0};
    const ready=testing||!!context42.rows;
    const profileOn=ready&&context42.profile_comments_enabled!==false;
    const eventOn=ready&&context42.event_comments_enabled!==false;
    const eventComment=eventOn&&typeof s.event_comment==='string'?s.event_comment.trim():'';
    const gap=attendanceReturnDays113(s,regTour.tournament_date);
    const chips=[attendanceTag87(s)];
    function add(label,color){chips.push('<span class="rosterTag39 '+color+'">'+label+'</span>')}
    if(gap>=60)add('Retour après une longue absence','blue42');
    if(s.back)add('Retour de blessure','swe-injury-badge103');
    if(s.pioneer)add('Pionnier','first');
    if(testing&&s.legendDemo)add('★ Légende','gold42');
    else if(s.games>50)chips.push('<span class="rosterTag39 gold42" title="'+Number(s.games)+' matchs disputés" aria-label="Légende · '+Number(s.games)+' matchs disputés">★ Légende</span>');
    const president=testing?pl.demoPresident===true:pl.id==='fc36cc8b-fa48-4e24-bfd5-64a651ea4c4e';
    if(president)add('👑 Président','gold42');
    const portrait=typeof players45==='undefined'?null:players45[testing?pl.portraitId:pl.id];
    const profile=typeof portraits46==='undefined'?null:portraits46[testing?pl.portraitId:pl.id];
    const custom=Array.isArray(s.monthly);
    const fixed=s.portrait??profile?.[1]??'';
    const weekly=(testing&&!special)||(!testing&&regTour.format!=='league'&&String(regTour.tournament_date)>='2026-12-24');
    const personal=custom&&s.monthly.length?s.monthly:(president?president44:portrait?.lines||[]);
    const hasProfile=!!(personal.length||fixed);
    const line=profileOn&&(!eventComment||hasProfile)?(weekly&&window.SWEPlayerPhraseRotation?
      window.SWEPlayerPhraseRotation.select({date:regTour.tournament_date,playerId:pl.id,personal,portrait:fixed}):
      (special?draw43(s,gap,regTour.id+pl.id,used,!custom&&president,custom?{lines:s.monthly}:portrait):fixed)):'';
    const story=[s.last?'Dernier SWÉ le '+esc(s.last.split('-').reverse().join('/')):'',line?'<i>'+esc(line)+'</i>':''].filter(Boolean).join(' · ');
    // Synthetic example only on the explicit TEST22 demo.
    const demoPerf=testing&&!special&&/^Joueur test 1(?:$| ·)/.test(pl.name)?{date:'2026-12-20',phrase:'Dé bit épi an pas désiziv : ou sav matjé, ou sav fè matjé !'}:null;
    const perf=eventOn&&!eventComment&&weekly&&window.SWEPerformancePhrase101?window.SWEPerformancePhrase101.publicLine(s.performance||demoPerf):null;
    const eventHtml=eventComment?'<span class="swe-event-comment103"><i>'+esc(eventComment)+'</i></span>':'';
    const perfHtml=perf?'<span class="swe-perf-public101"><b>⚽ Dernière performance · '+esc(perf.date)+(demoPerf?' · Démo':'')+'</b><i>'+esc(perf.phrase)+'</i></span>':'';
    return '<span class="chips42">'+chips.join('')+matchRatingBadge103(fromServer||null)+'</span>'+plannedParticipation88(s,planned)+(story?'<span class="story42">'+story+'</span>':'')+eventHtml+perfHtml;
  }
  function renderPublicRegistrationList(){
    if(!regTour||!regBox)return;
    const regs=registrations.filter(r=>r.tournament_id===regTour.id).sort((a,b)=>String(a.registered_at||a.created_at||'').localeCompare(String(b.registered_at||b.created_at||'')));
    const confirmed=regs.filter(r=>r.registration_status!=='waitlist'&&r.present);
    const waiting=regs.filter(r=>r.registration_status==='waitlist');
    const playerMap=new Map(players.map(x=>[x.id,x]));
    const tournamentTeams=new Map(teams.filter(team=>team.tournament_id===regTour.id).map(team=>[String(team.id),team]));
    const playerTeam=new Map(teamPlayers.filter(row=>tournamentTeams.has(String(row.team_id))).map(row=>[String(row.player_id),tournamentTeams.get(String(row.team_id))]));
    const special=testing?urlParams.get('portraits')==='1'||urlParams.get('president')==='1':
      typeof special46==='function'&&special46(regTour,tournaments);
    let backup;
    const fallback=()=>backup??=fallback47();
    const used43=new Map();
    const previousMvp=!testing&&regTour.format!=='league'&&publicPlayerRatingsEnabled?(previousMvp120===undefined?window.SWETournamentMVP?.previousMvp({tournament:regTour,tournaments,matches,goals,assignments:matchAssignments,players,teams}):previousMvp120):null;
    const listRows=confirmed.map((r,i)=>{
      const pl=playerMap.get(r.player_id);if(!pl)return '';
      const team=playerTeam.get(String(r.player_id));
      const host=(pl?.is_group_member===false&&r.registered_by_player_id)?playerMap.get(r.registered_by_player_id):null;
      const guest=pl?.is_group_member!==false?'Membre du groupe':(host?('Invité de '+host.name):publicGuestLabel(pl));
      const tag=badges42(pl,used43,special,fallback,isPlannedParticipation88(regTour,r))+(previousMvp&&String(previousMvp.player_id)===String(pl.id)?'<span class="swe-last-mvp120">🏆 MVP du dernier SWÉ · '+esc(Number(previousMvp.average).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2}))+'/10</span>':'');
      const when=publicRegistrationDateTime(r.registered_at||r.created_at);
      return '<div class="player row rosterRow39" style="align-items:flex-start"><b style="min-width:34px">'+(i+1)+'.</b>'+rosterPhoto39(pl)+'<span style="flex:1">'+esc(testing?pl.name.replace(/ · démo$/, ''):pl.name)+publicRegistrationPaidBadge(r,team)+tag+(guest&&pl.is_group_member===false?' <span class="guest-badge">'+esc(guest)+'</span>':'')+(team?'<div class="muted" style="margin-top:3px;font-size:12px;font-weight:800;color:#145b9b">⚽ Équipe '+esc(team.name||'sans nom')+'</div>':'')+(when?'<div class="muted" style="margin-top:3px;font-size:12px">🕒 Inscrit le '+esc(when)+'</div>':'')+'</span><span style="font-weight:700;color:'+(r.is_substitute?'#b45309':'#15803d')+'">'+(r.is_substitute?'Remplaçant':'Confirmé')+'</span></div>';
    }).filter(Boolean);
    const waitRows=waiting.map((r,i)=>{
      const pl=playerMap.get(r.player_id);if(!pl)return '';
      const host=(pl?.is_group_member===false&&r.registered_by_player_id)?playerMap.get(r.registered_by_player_id):null;
      const guest=pl?.is_group_member!==false?'Membre du groupe':(host?('Invité de '+host.name):publicGuestLabel(pl));
      const tag=badges42(pl,used43,special,fallback);
      const when=publicRegistrationDateTime(r.registered_at||r.created_at);
      return '<div class="player row rosterRow39" style="align-items:flex-start"><b style="min-width:34px">'+(i+1)+'.</b>'+rosterPhoto39(pl)+'<span style="flex:1">'+esc(pl.name)+publicRegistrationPaidBadge(r,playerTeam.get(String(r.player_id)))+tag+(guest&&pl.is_group_member===false?' <span class="guest-badge">'+esc(guest)+'</span>':'')+(when?'<div class="muted" style="margin-top:3px;font-size:12px">🕒 Inscrit le '+esc(when)+'</div>':'')+'</span><span style="font-weight:700;color:#b45309">Attente</span></div>';
    }).join('');
    const maxPublic=Number(regTour.max_players||20);
    const activePublic=regs.filter(r=>r.present);
    const subsPublic=confirmed.filter(r=>r.is_substitute);
    const remainingPublic=Math.max(0,maxPublic-activePublic.length);
    const count=$('#publicRegCount');if(count)count.textContent=activePublic.length+'/'+maxPublic+' inscrits • '+remainingPublic+' place'+(remainingPublic>1?'s':'')+' restante'+(remainingPublic>1?'s':'')+(subsPublic.length?' • '+subsPublic.length+' remplaçant'+(subsPublic.length>1?'s':''):'')+(waiting.length?' • '+waiting.length+' en attente':'');
    const list=$('#publicRegisteredList');if(list){
      const expanded=!!$('#publicMoreRegistrations')?.open;
      setStableHtml(list,legend42()+listRows.slice(0,5).join('')+(listRows.length>5?'<details id="publicMoreRegistrations"'+(expanded?' open':'')+'><summary><span class="when-closed">Voir les '+(listRows.length-5)+' autres inscrits</span><span class="when-open">Masquer la suite de la liste</span></summary>'+listRows.slice(5).join('')+'</details>':''));
    }
    const back=$('#back42');if(back)back.onclick=async()=>{back.disabled=true;await refresh42(!context42.rows[context42.mine].back);back.disabled=false};
    const wlist=$('#publicWaitList');if(wlist){setStableHtml(wlist,waitRows);wlist.parentElement.classList.toggle('hidden',!waiting.length)}
  }

  if(regTour){
    const linkedLeague=regTour.format==='league'?leagues.find(l=>l.id===regTour.league_id):null;
    $('#publicWorkspaceName').textContent=regTour.format==='league'
      ?(regTour.name||('Swé de '+(linkedLeague?.name||'Ligue')))
      :(regTour.name||('Tournoi du '+regTour.tournament_date));
    const regs=registrations.filter(r=>r.tournament_id===regTour.id);
    const confirmedRows=regs.filter(r=>r.registration_status!=='waitlist'&&r.present);
    const confirmed=confirmedRows.length;
    const substitutes=confirmedRows.filter(r=>r.is_substitute).length;
    const waiting=regs.filter(r=>r.registration_status==='waitlist'&&r.present).length;
    const publicAutoPlan=regTour.format==='league'?null:tournamentAutoPlan(confirmed,regTour);
    const publicFee=(Number(regTour.entry_fee_cents||0)/100).toLocaleString('fr-FR',{minimumFractionDigits:Number(regTour.entry_fee_cents||0)%100?2:0,maximumFractionDigits:2});
    const reservedPitchNames=(regTour.reserved_pitch_ids||[]).map(id=>S.sportsPitches.find(p=>p.id===id)?.name).filter(Boolean);
    const publicTerrainLabel=reservedPitchNames.length?reservedPitchNames.join(', '):(regTour.venue||'À préciser');
    const publicTime=regTour.start_time?String(regTour.start_time).slice(0,5):'À préciser';
    const publicAdminPayment=regTour.admin_payment_link_enabled&&regTour.admin_payment_link
      ? '<div class="player" style="margin-top:12px;background:#f3f8ff;border:1px solid #c6d9ee"><b>💳 Paiement de la participation</b><div class="muted" style="margin-top:5px">Paiement direct à l’organisateur via '+esc(regTour.admin_payment_provider||'son lien de paiement')+'.</div><a class="primary" style="display:inline-flex;margin-top:10px;text-decoration:none" href="'+esc(regTour.admin_payment_link)+'" target="_blank" rel="noopener noreferrer">Ouvrir le lien '+esc(regTour.admin_payment_provider||'de paiement')+'</a></div>'
      : '';
    regBox.innerHTML=
      '<div class="player"><b>'+esc(regTour.name||('Tournoi du '+regTour.tournament_date))+'</b><div id="publicRegCount" class="muted">'+confirmed+'/'+(regTour.max_players||35)+' inscrits'+(substitutes?' • '+substitutes+' remplaçant'+(substitutes>1?'s':''):'')+(waiting?' • '+waiting+' en attente':'')+'</div>'+
      (regTour.format!=='league'?(()=>{const plan=tournamentAutoPlan(confirmed,regTour);return '<div style="margin-top:7px;font-weight:800">⚙️ Scénario actuel : '+(plan.teams?plan.teams+' équipe'+(plan.teams>1?'s':'')+' • '+plan.pitches+' terrain'+(plan.pitches>1?'s':'')+(plan.subs?' • '+plan.subs+' remplaçant'+(plan.subs>1?'s':'')+(plan.dedicated?' attitré':' commun')+(plan.subs>1?'s':''):''):'moins de 10 joueurs — équipes non générables')+'</div>'})():'')+
      (regTour.registration_deadline?'<div style="margin-top:8px;padding:9px 11px;border-radius:10px;background:#f0fdf4;border:1px solid #bbf7d0"><b>⏱️ Compte à rebours des inscriptions</b><div data-registration-deadline="'+esc(regTour.registration_deadline)+'" style="margin-top:4px"></div><div class="muted">Fin des inscriptions : '+new Date(regTour.registration_deadline).toLocaleString('fr-FR',{timeZone:'America/Martinique',dateStyle:'short',timeStyle:'short'})+'</div></div>':'')+'</div>'+
      (regTour.format!=='league'
        ? '<div class="player" style="margin-top:12px;background:#eef8f2;border:1px solid #b7dfc4"><b>📍 Infos pratiques</b><div class="muted" style="margin-top:6px;line-height:1.7">Complexe / terrains : <b>'+esc(publicTerrainLabel)+'</b><br>Heure de réservation : <b>'+esc(publicTime)+'</b><br>Prix : <b>'+esc(publicFee)+' € / participant</b>'+(regTour.reservation_reference?'<br>Réservation : <b>'+esc(regTour.reservation_reference)+'</b>':'')+'</div><div class="muted" style="margin-top:8px;line-height:1.7"><b>Programme :</b><br>8h45 : arrivée, paiement + échauffement<br>9h00 : début du tournoi — les premières équipes arrivées commencent'+(regTour.third_half_active?'<br>11h00 : 3e mi-temps':'')+'</div></div>'
        : '')+publicAdminPayment+
      (publicAutoPlan&&confirmed>=10?'<div class="player" style="margin-top:12px;background:#eef8f2;border:1px solid #b7dfc4"><b>⚙️ Format prévu avec '+confirmed+' inscrits</b><div class="muted" style="margin-top:5px;line-height:1.6">'+publicAutoPlan.teams+' équipes • '+publicAutoPlan.pitches+' terrain'+(publicAutoPlan.pitches>1?'s':'')+(publicAutoPlan.subs?' • '+publicAutoPlan.subs+' remplaçant'+(publicAutoPlan.subs>1?'s':'')+(publicAutoPlan.dedicated?' attitré':' commun')+(publicAutoPlan.subs>1?'s':''):'')+'.'+(publicAutoPlan.subs?(publicAutoPlan.dedicated?' Un remplaçant attitré par équipe, rotation à cinq sur le terrain.':' Les remplaçants pourront jouer pour n’importe quelle équipe.'):'')+'</div></div>':'')+
      '<div class="player" style="margin-top:12px;background:#f8fbf9"><b>✅ Inscription</b><div class="muted" style="margin-top:6px;line-height:1.6">Inscris-toi en cliquant sur <b>« Je participe »</b>. Si tu viens accompagné, indique le nom de tes invités. Chaque membre peut ajouter jusqu’à <b>5 invités maximum</b>.</div></div>'+
      '<div class="space"></div><select id="publicPlayerSelect"><option value="">Choisis ton nom</option></select>'+
      '<div id="publicSelectedStatus" class="muted" style="margin-top:7px">Choisis ton nom pour voir ton statut.</div><div class="muted" style="margin-top:5px">Si un autre joueur t’a proposé une équipe, les boutons <b>Accepter</b> / <b>Refuser</b> apparaîtront ici après sélection de ton nom.</div><div id="publicTeamInvitationDecision" class="hidden" style="margin-top:10px"></div>'+
      '<div class="space"></div><div id="publicParticipationActions" class="row"><button id="publicJoin" class="primary">✅ Je participe</button><button id="publicLeave">❌ Je ne participe pas</button><button type="button" id="publicUpdateRegistrationContact150" hidden>📧 Mes coordonnées</button></div>'+
      '<div class="muted" style="font-size:.85rem;margin-top:8px">Si ton profil n’est pas encore rattaché à un compte SWÉ, <a href="/?start=player&amp;signup=1">crée gratuitement ton compte</a> pour retrouver tes performances.</div>'+
      '<div id="publicPaymentBox" data-payment-controller="app" class="hidden" style="margin-top:12px"></div>'+
      '<div id="publicThirdHalfRegistration" class="hidden" style="margin-top:12px"></div>'+
      (regTour.format==='league'
        ? '<div class="player" style="margin-top:12px;background:#fffdf4;border:1px solid #f2df9b"><b>🆕 Première fois ?</b><div class="muted" style="margin:5px 0 8px">Tu n’es pas encore membre du groupe ? Entre ton nom pour t’inscrire à cette Ligue.</div><input id="publicNewPlayerName" maxlength="60" placeholder="Ton prénom / nom"><div class="space"></div><button id="publicNewPlayerJoin" class="primary">M’inscrire pour la première fois</button></div>'
        : '<div class="player" style="margin-top:12px;background:#fff7ed;border:1px solid #fed7aa"><b>🤝 Tu ne participes pas mais tu invites quelqu’un ?</b><div class="muted" style="margin-top:6px;line-height:1.6">Aucun problème : <b>sélectionne simplement ton nom</b> dans la liste ci-dessus, sans cliquer sur « Je participe », puis saisis le nom de ton invité ci-dessous. Ton invité sera rattaché à ton nom et <b>toi, tu ne seras pas inscrit au tournoi</b>.</div></div>')+
      '<details class="player" id="publicGuestFields" style="margin-top:12px"><summary style="cursor:pointer"><b>👤 Mes invités</b></summary><div class="muted" style="margin:4px 0 8px">'+
        (regTour.format==='league'
          ? 'Sélectionne ton nom ci-dessus puis ajoute tes invités un par un. Tu peux en ajouter jusqu’à <b>5 au total</b> pour ce Swé.'
          : 'Pour un tournoi, une personne extérieure ne peut pas s’inscrire seule : elle doit être <b>invitée par un membre du groupe</b>. Sélectionne ton nom puis ajoute ton ou tes invités, même si toi-même tu ne participes pas. Tu peux en ajouter jusqu’à <b>5 au total</b>.')+
      '</div><div id="publicPreviousGuestsWrap" class="hidden"><label for="publicPreviousGuest"><b>Retrouver un ancien invité</b></label><select id="publicPreviousGuest" style="text-align:center;text-align-last:center;font-size:16px;font-weight:800"><option value="">Ajouter un nouvel invité</option></select><p class="muted">Les invités déjà inscrits à cette édition sont indiqués dans la liste.</p></div><label for="publicGuestName">Nom de l’invité</label><input id="publicGuestName" style="text-align:center;font-size:16px;font-weight:800" maxlength="60" placeholder="Nom du nouvel invité ou de l’invité sélectionné"><label class="row" style="margin-top:8px;justify-content:flex-start"><input id="publicGuestMember" type="checkbox" style="width:auto"><span>Ajouter cet invité comme membre du groupe</span></label><div id="publicGuestPhoneWrap" class="hidden" style="margin-top:8px"><input id="publicGuestPhone" type="tel" inputmode="tel" placeholder="Numéro de mobile de l’invité"><div class="muted" style="margin-top:4px">Le numéro est demandé uniquement pour créer sa fiche membre. Il reste privé et visible uniquement par l’administrateur.</div></div><div class="space"></div><button id="publicAddGuest" class="primary">+ Ajouter mon invité</button></details>'+
      (crownDedicatedReserves(regTour)?'<div id="publicRegStatus" class="player"><b>🟠 Remplaçants attitrés</b><p>Six équipes de cinq sur le terrain. Les joueurs inscrits après les 30 premiers sont affectés à une seule équipe, avec une place garantie et des rotations dans leur équipe.</p></div>':'<div id="publicRegStatus" class="player" style="margin-top:12px;background:#fff7ed;border:1px solid #fed7aa;line-height:1.6"><b>🟠 Comment fonctionne le statut « Remplaçant » ?</b><div class="muted" style="margin-top:6px">Le statut remplaçant est attribué uniquement lorsqu’il n’y a pas encore assez de joueurs pour constituer une équipe complète supplémentaire de <b>5 joueurs</b>.<br><br><b>Exemple :</b> avec <b>14 inscrits</b>, on peut former <b>2 équipes complètes de 5</b> : les joueurs classés de la 11e à la 14e place sont donc <b>4 remplaçants</b>. Dès qu’un <b>15e joueur</b> s’inscrit, ces 5 joueurs forment la <b>3e équipe complète</b> et ne sont plus remplaçants.<br><br>Même principe ensuite : 16 à 19 inscrits = remplaçants pour préparer la 4e équipe ; à 20 inscrits = 4 équipes complètes. L’ordre est basé sur la <b>date et l’heure d’inscription</b>, affichées sous le nom de chaque joueur dans la liste.</div></div>')+
      '<h3 style="margin-top:18px">👥 Liste des inscrits</h3><div id="publicRegisteredList"></div>'+
      '<div id="publicWaitWrap" class="'+(waiting?'':'hidden')+'"><h3 style="margin-top:14px">⏳ Liste d’attente</h3><div id="publicWaitList"></div></div>';
    renderPublicRegistrationList();refresh42();
    updateTournamentCountdowns();
    const publicDeadline=tournamentDeadlineMs(regTour);
    const publicRegistrationExpired=regTour.format!=='league'&&publicDeadline!==null&&Date.now()>=publicDeadline;
    if(publicRegistrationExpired){
      const st=$('#publicRegStatus');
      if(st)st.innerHTML='<b>⛔ Inscriptions terminées.</b> La clôture était fixée la veille du tournoi à 17h.';
      ['publicJoin','publicAddGuest','publicNewPlayerJoin'].forEach(id=>{const b=$('#'+id);if(b)b.disabled=true;});
    }

    if(publicThirdHalf&&regTour.third_half_active){document.querySelectorAll('#publicThirdHalfDonorCard').forEach(x=>x.remove());
      const donorCard=document.createElement('div');donorCard.id='publicThirdHalfDonorCard';
      donorCard.className='card';
      donorCard.innerHTML='<h2 class="sectiontitle">🧊 Top donateurs de la 3e mi-temps</h2><p class="muted">Le classement apparaîtra ici dès que les participations à la glacière seront enregistrées par l’organisateur.</p><div id="publicCoolerDonors"></div>';
      regBox.parentElement?.insertBefore(donorCard,regBox.nextSibling);
    }

    setTimeout(updateTournamentCountdowns,0);
    const PUBLIC_GUEST_LIMIT=5;
    let publicThirdHalfState=null;
    let publicSupplyRevision=0;
    let publicThirdHalfLoadedAt=0;
    let publicThirdHalfPaymentDraft=null;
    let publicSupplyDraft={playerId:null,item:'',saving:false,message:''};
    const supplyOptions={
      cooler:'Une glacière',ice:'Des glaçons',beers_3:'3 bières',beers_6:'6 bières',beers_12:'12 bières',
      soft_drinks:'Des boissons sans alcool',ti_punch:'Du ti-punch',fruits:'Des fruits',cups:'Des gobelets',
      snacks:'Des amuse-gueules',other:'Un autre apport'
    };
    const contributionLabels={...supplyOptions,beer:'Bières',beers:'Bières',beers_5:'5 bières'};
    let publicThirdHalfPreference={playerId:null,data:null,loading:false};
    let publicThirdHalfPreferenceSeq=0;

    function setPublicCoolerPaymentStatus(message,tone='error'){
      if(publicThirdHalfPaymentDraft){
        publicThirdHalfPaymentDraft.message=message||'';
        publicThirdHalfPaymentDraft.tone=tone;
      }
      const status=$('#publicCoolerLinkStatus');
      if(!status)return;
      status.textContent=message||'';
      status.className=message?'third-half-payment-status '+tone:'third-half-payment-status hidden';
    }

    function publicThirdHalfPackagesHtml(state){
      const packs=Array.isArray(state?.packages)?state.packages:[];
      if(!packs.length)return '';
      return '<div class="third-half-pack-list"><b>🥤 Packs proposés avec ce Swé</b>'+packs.map(p=>'<div class="third-half-pack"><div><b>'+esc(p.name)+'</b><small>'+esc(p.description||'Pack partenaire du complexe')+(p.contains_alcohol?' • Réservé aux adultes':'')+'</small></div><strong>'+euroCents(p.public_price_cents)+'</strong></div>').join('')+'<div class="muted">Offres publiées par SWÉ pour le complexe associé au tournoi.</div></div>';
    }

    function renderPublicThirdHalfRegistration(){
      const box=$('#publicThirdHalfRegistration');
      const state=publicThirdHalfState;
      const donorHost=$('#publicCoolerDonors');
      if(state&&donorHost){
        donorHost.sweDonorSummary=state;
        window.sweRenderPublicDonors?.(state);
      }
      if(!box)return;
      if(!publicThirdHalf||!regTour.third_half_active||!state?.enabled){box.className='hidden';box.innerHTML='';return;}
      const pid=$('#publicPlayerSelect')?.value||'';
      const reg=registrations.find(r=>r.tournament_id===regTour.id&&String(r.player_id)===String(pid)&&r.present&&r.registration_status!=='cancelled');
      const amount=Math.max(0,Math.min(500,Number(state.suggested_amount_cents||0)));

      const owner=String(pid)===String(state.responsible_player_id||'');
      const ownerName=state.responsible_player_name||'À désigner';
      const ownerInitial=ownerName.trim().charAt(0).toUpperCase()||'?';
      const tasks=Array.isArray(state.logistics_tasks)?state.logistics_tasks:[];
      const taskMap=new Map(tasks.map(x=>[x.key,x]));
      const paymentPlanStatus=!state.responsible_player_id?'À attribuer':state.payment_link_ready?'Lien '+esc(state.provider||'de paiement')+' prêt':state.responsible_registered===false?'Gestion hors plateforme':'Lien en préparation';
      const contributions=Array.isArray(state.contributions)?state.contributions:[],pool=Math.max(0,Number(state.money_pool_cents||0)),donors=contributions.filter(x=>x.contribution_mode==='money'||x.contribution_item),donorRow=x=>'<div class="third-half-donor-row">'+playerAvatarHtml({name:x.player_name,avatar_url:x.avatar_url})+'<span><strong>'+esc(x.player_name||'Joueur')+'</strong><small>'+(x.contribution_mode==='money'?(window.swePublicDonorPaymentMarkup115?.(x,state.onsite_collector_name,'left')||('💶 '+euroCents(x.contribution_amount_cents||0)+esc(window.swePublicDonorStatus114?.(x,state.onsite_collector_name)||''))):'🎒 '+esc(contributionLabels[x.contribution_item]||'Apport matériel'))+'</small></span></div>',donorPreview=donors.slice(0,4).map(donorRow).join(''),donorRemainder=donors.length>4?'<details class="third-half-more-donors"><summary>Voir les '+(donors.length-4)+' autres contributions</summary>'+donors.slice(4).map(donorRow).join('')+'</details>':'',contributionBoard='<section class="third-half-contribution-board" aria-label="Participations du groupe"><div class="third-half-contribution-summary"><div><span>CAGNOTTE ANNONCÉE</span><b>'+euroCents(pool)+'</b><small>'+Number(state.money_donor_count||0)+' participation financière'+(Number(state.money_donor_count||0)>1?'s':'')+'</small></div><div><span>APPORTS MATÉRIELS</span><b>'+donors.filter(x=>x.contribution_mode==='supplies').length+'</b><small>déjà prévus par le groupe</small></div></div><div class="third-half-donor-list"><b>Ce que le groupe apporte</b>'+(donors.length?donorPreview+donorRemainder:'<p class="muted">Personne n’a encore annoncé sa participation.</p>')+'</div></section>';
      if(publicSupplyDraft.playerId!==pid)publicSupplyDraft={playerId:pid,item:'',saving:false,message:''};
      const draft=publicSupplyDraft,canAdd=!!reg&&regTour.status!=='finished';
      const mySupplies=contributions.filter(x=>x.player_id===pid&&x.contribution_mode==='supplies');
      const planned=new Set(mySupplies.map(x=>x.contribution_item));
      const personalSupplies=!reg?'':'<section class="third-half-my-supplies" aria-label="Mes apports prévus"><h4>Mes apports prévus</h4>'+
        (mySupplies.length?'<ul>'+mySupplies.map(x=>{
          const label=contributionLabels[x.contribution_item]||'Apport matériel';
          const remove=canAdd&&x.player_supplied?'<button type="button" data-remove-supply="'+esc(x.contribution_item)+'" aria-label="Retirer cet apport · '+esc(label)+'" '+(draft.saving?'disabled':'')+'>Retirer</button>':'';
          return '<li><span>'+esc(label)+(x.player_supplied===false?' <small>Prévu par l’organisateur</small>':'')+'</span>'+remove+'</li>';
        }).join('')+'</ul>':'<p class="muted">Tu n’as encore prévu aucun apport matériel.</p>')+
        '<p class="muted" role="status" data-supply-feedback>'+esc(draft.message)+'</p></section>';
      async function changeSupply(item,remove){
        if(!canAdd||!item||draft.saving||draft!==publicSupplyDraft)return;
        const label=contributionLabels[item]||'cet apport';
        if(remove&&!confirm('Retirer « '+label+' » de tes apports prévus ?'))return;
        draft.saving=true;
        renderPublicThirdHalfRegistration();
        try{
          const {data,error}=await sb.rpc(remove?'remove_public_third_half_supply':'add_public_third_half_supply',
            {p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_item:item});
          if(error)throw error;
          if(!Array.isArray(data?.contributions))throw new Error('Actualise la liste pour vérifier ton apport.');
          publicSupplyRevision++;
          publicThirdHalfState={...publicThirdHalfState,...data};
          publicThirdHalfLoadedAt=Date.now();
          if(!remove)draft.item='';
          draft.message=(remove?'Apport retiré · ':'Apport enregistré · ')+label;
          if(remove&&publicThirdHalfPreference.playerId===pid&&!publicThirdHalfPreference.dirty&&publicThirdHalfPreference.data?.contribution_item===item){
            publicThirdHalfPreference.data={...publicThirdHalfPreference.data,contribution_mode:null,contribution_item:null};
          }
        }catch(error){
          draft.message=error?.message||'La modification a échoué. Réessaie.';
        }finally{
          draft.saving=false;
          renderPublicThirdHalfRegistration();
        }
      }
      function bindWithdrawals(){
        box.querySelectorAll('[data-remove-supply]').forEach(btn=>{btn.onclick=()=>changeSupply(btn.dataset.removeSupply,true);});
      }
      if(regTour.admin_payment_link_enabled && regTour.admin_payment_provider==='Revolut'){
        box.className='third-half-registration';
        const assigned=tasks.filter(x=>x.player_name);
        const logistics=assigned.length?'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">'+assigned.map(x=>'<span style="padding:8px 12px;border-radius:10px;background:#e8f2ff;color:#173d65">'+esc(({ice:'❄️ Glaçons',cooler:'🧊 Glacière',beer:'🍺 Bières',beers:'🍺 Bières'})[x.key]||contributionLabels[x.key]||'Apport matériel')+' : <b>'+esc(x.player_name)+'</b></span>').join('')+'</div>':'';
        const supplyForm='<div class="third-half-supply-choice"><label for="publicExtraSupply"><b>Qu’apportes-tu à la 3e mi-temps ?</b></label>'+
          '<select id="publicExtraSupply" '+(!canAdd||draft.saving?'disabled':'')+'><option value="">Choisir un apport</option>'+
          Object.entries(supplyOptions).map(([key,label])=>'<option value="'+key+'" '+(planned.has(key)?'disabled':draft.item===key?'selected':'')+'>'+esc(label)+(planned.has(key)?' · déjà prévu':'')+'</option>').join('')+'</select>'+
          (canAdd?'<button id="publicAddSupply" type="button" class="primary" '+(!draft.item||draft.saving?'disabled':'')+'>'+(draft.saving?'Enregistrement…':'Ajouter mon apport')+'</button>':'')+
          '<p class="muted">'+esc(canAdd?'':regTour.status==='finished'?'Ce tournoi est terminé.':'Sélectionne ton nom et inscris-toi pour ajouter un apport.')+'</p></div>';
        const pending=state.cooler_pending||[];
        const payLink=cents=>{
          const url=new URL(regTour.admin_payment_link);
          url.searchParams.set('currency','EUR');
          url.searchParams.set('amount',String(cents));
          return url.href;
        };
        const ownPending=pending.filter(x=>x.player_id===pid);
        const ownConfirmed=contributions.filter(x=>x.player_id===pid&&x.contribution_mode==='money').reduce((sum,x)=>sum+Number(x.confirmed_cents||0),0);
        const included=Number(reg?.cooler_choice_cents||0);
        const includedPending=included>0&&!reg.manual_paid_at&&!reg.online_paid?'<p>Dans ton inscription : '+euroCents(included)+' pour la glacière · '+(reg.payment_preference==='online'?'En attente de validation par l’admin':'À régler sur place')+'</p>':'';
        const pendingHtml=includedPending+(ownConfirmed?'<p><strong>✓ Ta participation validée pour la glacière : '+euroCents(ownConfirmed)+'</strong></p>':'')+(pending.length?'<p><strong>Contributions séparées en attente : '+euroCents(pending.reduce((sum,x)=>sum+Number(x.cents),0))+'</strong></p>':'')+ownPending.map(x=>'<p style="background:#e5e7eb;color:#374151;padding:10px;border-radius:8px">Ta contribution de '+euroCents(x.cents)+' · En attente de validation. <a target="_blank" rel="noopener noreferrer" href="'+esc(payLink(x.cents))+'">Ouvrir Revolut ↗</a></p>').join('')+(ownPending.length?'<button type="button" data-check-cooler-status>Actualiser le statut de ma contribution</button>':'');
        const html='<div style="background:#153e65;color:white;padding:20px;border-radius:16px"><small style="color:#b9ddff;font-weight:800;letter-spacing:1px">SWÉ • LA 3E MITAN</small><h3 style="color:white;margin:8px 0">🧊 La glacière des Sheggueys</h3><p style="color:white;margin:0">Après l’effort, le réconfort ! Chacun participe selon ses envies.</p></div><div style="padding:14px"><p>Tu peux contribuer à la glacière séparément, même si tu règles le tournoi sur place. Si tu as déjà inclus la glacière dans ton paiement du tournoi, inutile de payer une seconde fois.</p><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">'+[3,5,10,0].map((n,i)=>'<button type="button" data-cooler-extra="'+n+'" aria-label="'+(n?'Contribuer '+n+' euros à la glacière':'Contribuer un montant libre')+'"  style="display:block;padding:14px 6px;text-align:center;border-radius:12px;text-decoration:none;border:1px solid '+['#b9d9f4','#efd6a4','#d8c8f4','#b9dfcd'][i]+';background:'+['#e3f2ff','#fff0d6','#eee5ff','#e7f6ee'][i]+';color:'+['#185a99','#985a0a','#6741a5','#16634b'][i]+'"><strong style="display:block;font-size:1.35rem">'+(n?'+'+n+' €':'Montant libre')+'</strong><small>Contribuer à la glacière</small></button>').join('')+'</div><p style="font-size:.85rem;margin:12px 0">💳 Paiement centralisé via Revolut ou sur place. Les montants annoncés ne constituent pas une confirmation d’encaissement.</p>'+pendingHtml+'<p data-extra-message role="status"></p>'+personalSupplies+supplyForm+logistics+contributionBoard+'</div>';
        setStableHtml(box,html);
        const check=box.querySelector('[data-check-cooler-status]');
        if(check)check.onclick=async()=>{check.disabled=true;try{await refreshPendingCoolerStatus(true);}finally{check.disabled=false;}};
        bindWithdrawals();
        const selectSupply=box.querySelector('#publicExtraSupply'),addSupply=box.querySelector('#publicAddSupply');
        if(addSupply){
          selectSupply.onchange=()=>{
            draft.item=selectSupply.value;
            draft.message='';
            box.querySelector('[data-supply-feedback]').textContent='';
            addSupply.disabled=!draft.item||draft.saving;
          };
          addSupply.onclick=()=>changeSupply(draft.item,false);
        }
        box.querySelectorAll('[data-cooler-extra]').forEach(button=>{
          button.onclick=async()=>{
            const message=box.querySelector('[data-extra-message]');
            if(!reg){message.textContent='Sélectionne ton nom et inscris-toi avant de contribuer.';return;}
            const amount=button.dataset.coolerExtra==='0'?prompt('Quel montant souhaites-tu ajouter à la glacière (en euros) ?'):button.dataset.coolerExtra;
            if(amount===null)return;
            const value=amount.trim().replace(',','.');
            const cents=Math.round(Number(value)*100);
            if(!/^\d+(?:\.\d{1,2})?$/.test(value)||cents<=0||cents>1000000){message.textContent='Indique un montant entre 0,01 € et 10 000 €.';return;}
            button.disabled=true;
            message.textContent='Enregistrement de ta contribution…';
            const {error}=await sb.rpc('request_cooler_extra',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_cents:cents});
            button.disabled=false;
            if(error){message.textContent=error.message;return;}
            message.textContent='Contribution de '+euroCents(cents)+' enregistrée. En attente de validation par l’admin.';
            await loadPublicThirdHalfRegistration(true);
          };
        });
        return;
      }
      const publicPlan='<section class="third-half-public-plan" aria-label="Organisation prévue"><div class="third-half-public-plan-head"><div><span>PRÉPARATION DU MATCH</span><h4>Organisation prévue</h4></div><small>Visible par tous les joueurs</small></div><div class="third-half-public-plan-grid"><div class="third-half-public-plan-card"><span aria-hidden="true">🧊</span><div><small>GLACIÈRE</small><b>'+esc(taskMap.get('cooler')?.player_name||'À attribuer')+'</b></div></div><div class="third-half-public-plan-card"><span aria-hidden="true">❄️</span><div><small>GLAÇONS</small><b>'+esc(taskMap.get('ice')?.player_name||'À attribuer')+'</b></div></div><div class="third-half-public-plan-card payment"><span aria-hidden="true">💳</span><div><small>LIEN DE PARTICIPATION</small><b>'+esc(ownerName)+'</b><em>'+paymentPlanStatus+'</em></div></div></div>'+contributionBoard+'</section>';
      let action='';
      if(!state.responsible_player_id){
        action='<div class="third-half-pending">Le responsable du lien de participation reste à désigner par l’administrateur.</div>';
      }else if(owner&&state.can_manage){
        if(!publicThirdHalfPaymentDraft||String(publicThirdHalfPaymentDraft.playerId)!==String(pid)){
          publicThirdHalfPaymentDraft={playerId:pid,provider:state.provider||'',link:state.payment_link||'',amount:amount||300,dirty:false,saving:false,message:'',tone:'success'};
        }else if(!publicThirdHalfPaymentDraft.dirty&&!publicThirdHalfPaymentDraft.saving){
          publicThirdHalfPaymentDraft.provider=state.provider||'';
          publicThirdHalfPaymentDraft.link=state.payment_link||'';
          publicThirdHalfPaymentDraft.amount=amount||300;
        }
        const paymentDraft=publicThirdHalfPaymentDraft;
        const contributionMode=state.responsible_contribution_mode||'money';
        const contributionAmount=Math.max(50,Math.min(500,Number(state.responsible_contribution_amount_cents||amount||300)));
        const contributionItem=state.responsible_contribution_item||'beers_3';
        action='<div class="third-half-owner-form"><div class="third-half-owner-banner"><div><span>TA MISSION</span><b>Tu gères le lien de participation</b></div><em>Responsable paiement</em></div>'+
          '<div class="third-half-owner-section"><b>1. Ta participation personnelle</b><div class="muted">Choisis soit une participation financière, soit ce que tu apportes directement.</div><div class="grid g2"><label><span class="muted">Type de participation</span><select id="publicCoolerContributionMode"><option value="money" '+(contributionMode==='money'?'selected':'')+'>Participation financière</option><option value="supplies" '+(contributionMode==='supplies'?'selected':'')+'>Apport matériel</option></select></label><label id="publicCoolerContributionMoney"><span class="muted">Montant personnel</span><select id="publicCoolerContributionAmount">'+[50,100,150,200,250,300,350,400,450,500].map(c=>'<option value="'+c+'" '+(contributionAmount===c?'selected':'')+'>'+euroCents(c)+'</option>').join('')+'</select></label><label id="publicCoolerContributionSupplies"><span class="muted">Ce que tu apportes</span><select id="publicCoolerContributionItem">'+[['cooler','Une glacière'],['ice','Des glaçons'],['beers_3','3 bières'],['beers_5','5 bières'],['beers_6','6 bières'],['soft_drinks','Boissons sans alcool'],['snacks','Snacks / apéritif'],['other','Autre apport']].map(([v,l])=>'<option value="'+v+'" '+(contributionItem===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label></div></div>'+
          '<button id="publicSaveCoolerPlan" class="third-half-plan-button" type="button">Enregistrer ma participation</button>'+
          '<div class="third-half-owner-section third-half-payment-config"><b>2. Ton lien pour les participations du groupe</b><div class="muted">Le lien est personnel et l’argent arrive directement sur ton compte. Le montant demandé à chaque membre reste plafonné à 5 €.</div><div class="grid g2"><label><span class="muted">Solution obligatoire</span><select id="publicCoolerProvider" required aria-describedby="publicCoolerLinkStatus"><option value="">Choisir…</option>'+['Revolut','PayPal','Sumeria','Lydia','Autre'].map(x=>'<option '+(paymentDraft.provider===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label><span class="muted">Montant demandé</span><select id="publicCoolerAmount">'+[50,100,150,200,250,300,350,400,450,500].map(c=>'<option value="'+c+'" '+(Number(paymentDraft.amount)===c?'selected':'')+'>'+euroCents(c)+'</option>').join('')+'</select></label></div><label><span class="muted">Ton lien HTTPS</span><input id="publicCoolerLink" type="url" maxlength="500" placeholder="https://..." value="'+esc(paymentDraft.link)+'" required aria-describedby="publicCoolerLinkStatus"></label><div id="publicCoolerLinkStatus" class="third-half-payment-status '+(paymentDraft.message?esc(paymentDraft.tone):'hidden')+'" role="status" aria-live="polite">'+esc(paymentDraft.message||'')+'</div><button id="publicSaveCoolerLink" class="primary" type="button" '+(paymentDraft.saving?'disabled':'')+'>'+(paymentDraft.saving?'Enregistrement…':state.payment_link_ready?'Mettre à jour mon lien':'Activer mon lien pour les inscrits')+'</button></div></div>';
      }else if(owner&&!state.can_manage){
        if(state.responsible_registered===false){
          action='<div class="third-half-owner-locked"><b>'+esc(ownerName)+', l’administrateur t’a confié le lien de participation.</b><p>Tu n’es pas inscrit à ce Swé : les missions restent visibles, mais le paiement sera géré hors plateforme.</p><small>Pour intégrer ton lien personnel, inscris-toi d’abord au tournoi puis reviens sur cette page.</small></div>';
        }else{
        const back=new URL(location.href);back.searchParams.delete('coolerLink');
        const authBase={start:'player',joinSwe:String(regTour.id),coolerOwner:ownerName,coolerReturn:back.toString()};
        const signup=new URLSearchParams({...authBase,coolerAction:'signup'}),login=new URLSearchParams({...authBase,coolerAction:'login'});
        const linkState=new URLSearchParams(location.search).get('coolerLink');
        const lockedMessage=linkState==='pending'?'<div class="third-half-link-pending"><b>⏳ Rattachement en attente</b><span>L’organisateur doit confirmer que ce profil t’appartient. Dès validation, recharge cette page pour configurer la glacière.</span></div>':linkState==='error'?'<div class="third-half-link-pending error"><b>Rattachement à vérifier</b><span>Connecte-toi puis demande à l’organisateur de confirmer ton profil joueur.</span></div>':'';
        action='<div class="third-half-owner-locked"><b>'+esc(ownerName)+', l’administrateur t’a confié le lien de participation.</b><p>Crée gratuitement ton compte joueur ou connecte-toi pour indiquer ta participation et ajouter ton lien personnel. Le compte SWÉ est demandé uniquement pour cette fonction ; les autres participants n’en ont pas besoin.</p>'+lockedMessage+'<div class="third-half-account-actions"><a href="'+esc(APP_URL+'?'+signup.toString())+'">Créer mon compte gratuitement →</a><a class="secondary" href="'+esc(APP_URL+'?'+login.toString())+'">J’ai déjà un compte</a></div><small>Tu ne peux pas assurer cette mission ? Préviens l’organisateur afin qu’il désigne une autre personne.</small></div>';
        }
      }else{
        const preference=publicThirdHalfPreference.playerId===pid?publicThirdHalfPreference:null;
        if(!pid){
          action='<div class="third-half-pending">Sélectionne d’abord ton nom dans l’inscription.</div>';
        }else if(!reg){
          action='<div class="third-half-pending">Confirme d’abord ta présence au Swé pour répondre à la 3e mi-temps.</div>';
        }else if(!preference||preference.loading){
          action='<div class="third-half-pending">Chargement de ta réponse…</div>';
        }else{
          const pref=preference.data||{},participating=pref.participating===true,declined=pref.participating===false;
          const contributionMode=pref.contribution_mode||'money';
          const contributionAmount=Math.max(50,Math.min(500,Number(pref.contribution_amount_cents||amount||300)));
          const contributionItem=pref.contribution_item||'soft_drinks';
          const contributionFields='<div id="publicThirdHalfContributionFields" class="third-half-contribution-fields '+(participating?'':'hidden')+'"><div class="third-half-choice-grid"><label class="third-half-choice-card"><input type="radio" name="publicThirdHalfContributionMode" value="money" '+(contributionMode==='money'?'checked':'')+'><span><b>Participation financière</b><small>Versée directement à '+esc(ownerName)+'</small></span></label><label class="third-half-choice-card"><input type="radio" name="publicThirdHalfContributionMode" value="supplies" '+(contributionMode==='supplies'?'checked':'')+'><span><b>J’apporte quelque chose</b><small>Choisis un besoin concret du groupe</small></span></label></div><label id="publicThirdHalfMoneyField" class="third-half-field '+(contributionMode==='supplies'?'hidden':'')+'"><span>Montant</span><select id="publicThirdHalfContributionAmount">'+[50,100,150,200,250,300,350,400,450,500].map(c=>'<option value="'+c+'" '+(contributionAmount===c?'selected':'')+'>'+euroCents(c)+'</option>').join('')+'</select></label><label id="publicThirdHalfSuppliesField" class="third-half-field '+(contributionMode==='supplies'?'':'hidden')+'"><span>Ce que tu apportes</span><select id="publicThirdHalfContributionItem">'+[['cooler','Une glacière'],['ice','Des glaçons'],['beers_3','3 bières'],['beers_6','6 bières'],['beers_3','3 bières'],['beers_5','5 bières'],['beers_6','6 bières'],['ti_punch','Du ti-punch'],['fruits','Des fruits'],['cups','Des gobelets'],['soft_drinks','Des boissons sans alcool'],['snacks','Des amuse-gueules'],['other','Un autre apport']].map(([v,l])=>'<option value="'+v+'" '+(contributionItem===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+(state.payment_link_ready&&state.payment_link&&contributionMode==='money'?'<a id="publicCoolerPayLink" class="third-half-pay-button" href="'+esc(state.payment_link)+'" target="_blank" rel="noopener noreferrer">Ouvrir le lien '+esc(state.provider||'de paiement')+' • '+euroCents(contributionAmount)+'</a>':'')+'</div>';
          action='<div class="third-half-response"><div class="third-half-response-title"><span class="third-half-response-number">4</span><div><b>Participeras-tu à la 3e mi-temps ?</b><small>Aucun compte SWÉ n’est nécessaire pour répondre.</small></div></div><div class="third-half-answer-buttons"><button id="publicThirdHalfYes" type="button" class="'+(participating?'selected':'')+'">✓ Oui, je participe</button><button id="publicThirdHalfNo" type="button" class="'+(declined?'selected':'')+'">Non, pas cette fois</button></div>'+contributionFields+'<div id="publicThirdHalfPreferenceStatus" class="third-half-payment-status hidden" role="status" aria-live="polite"></div><button id="publicSaveThirdHalfPreference" type="button" class="primary third-half-save-answer" '+(!participating&&!declined?'disabled':'')+'>'+(pref.updated_at?'Mettre à jour ma réponse':'Enregistrer ma réponse')+'</button></div>';
        }
      }
      box.className='third-half-registration';
      const thirdHalfHtml='<div class="third-half-registration-head"><div class="third-half-head-main"><div class="third-half-head-icon" aria-hidden="true">🧊</div><div class="third-half-head-copy"><span>ORGANISATION • 3E MI-TEMPS</span><h3>La glacière du match</h3><p>Boissons, glaçons et missions : tout est organisé ici.</p></div></div><div class="third-half-owner"><small>Lien de participation</small><div><span class="third-half-owner-avatar" aria-hidden="true">'+esc(ownerInitial)+'</span><b>'+esc(ownerName)+'</b></div></div></div>'+publicThirdHalfPackagesHtml(state)+publicPlan+'<div data-personal-supplies>'+personalSupplies+'</div>'+action;
      const keepPaymentEditor=owner&&state.can_manage&&publicThirdHalfPaymentDraft?.dirty&&!!box.querySelector('#publicCoolerLink');
      if(!keepPaymentEditor)setStableHtml(box,thirdHalfHtml);
      else setStableHtml(box.querySelector('[data-personal-supplies]'),personalSupplies);
      bindWithdrawals();
      const mode=$('#publicCoolerContributionMode');
      const toggleContribution=()=>{const supplies=mode?.value==='supplies';$('#publicCoolerContributionMoney')?.classList.toggle('hidden',supplies);$('#publicCoolerContributionSupplies')?.classList.toggle('hidden',!supplies);};
      if(mode){mode.onchange=toggleContribution;toggleContribution();}
      const setPreferenceAnswer=participating=>{
        if(publicThirdHalfPreference.playerId!==pid)return;
        publicThirdHalfPreference.dirty=true;
        publicThirdHalfPreference.data={...(publicThirdHalfPreference.data||{}),participating};
        renderPublicThirdHalfRegistration();
      };
      const rememberPreferenceDraft=patch=>{
        if(publicThirdHalfPreference.playerId!==pid)return;
        publicThirdHalfPreference.dirty=true;
        publicThirdHalfPreference.data={...(publicThirdHalfPreference.data||{}),...patch};
      };
      if($('#publicThirdHalfYes'))$('#publicThirdHalfYes').onclick=()=>setPreferenceAnswer(true);
      if($('#publicThirdHalfNo'))$('#publicThirdHalfNo').onclick=()=>setPreferenceAnswer(false);
      document.querySelectorAll('input[name="publicThirdHalfContributionMode"]').forEach(input=>input.onchange=()=>{
        const supplies=input.value==='supplies';
        rememberPreferenceDraft({contribution_mode:input.value});
        $('#publicThirdHalfMoneyField')?.classList.toggle('hidden',supplies);
        $('#publicThirdHalfSuppliesField')?.classList.toggle('hidden',!supplies);
        $('#publicCoolerPayLink')?.classList.toggle('hidden',supplies);
      });
      const preferenceAmount=$('#publicThirdHalfContributionAmount');if(preferenceAmount)preferenceAmount.onchange=()=>rememberPreferenceDraft({contribution_amount_cents:Number(preferenceAmount.value||0)});
      const preferenceItem=$('#publicThirdHalfContributionItem');if(preferenceItem)preferenceItem.onchange=()=>rememberPreferenceDraft({contribution_item:preferenceItem.value||''});
      const savePreference=$('#publicSaveThirdHalfPreference');if(savePreference)savePreference.onclick=async()=>{
        const participating=publicThirdHalfPreference.data?.participating;
        const contributionMode=participating?(document.querySelector('input[name="publicThirdHalfContributionMode"]:checked')?.value||'money'):null;
        const contributionAmount=participating&&contributionMode==='money'?Number($('#publicThirdHalfContributionAmount')?.value||0):0;
        const contributionItem=participating&&contributionMode==='supplies'?($('#publicThirdHalfContributionItem')?.value||''):null;
        const status=$('#publicThirdHalfPreferenceStatus');
        savePreference.disabled=true;savePreference.textContent='Enregistrement…';
        if(status){status.className='third-half-payment-status pending';status.textContent='Enregistrement de ta réponse…';}
        const {data,error}=await sb.rpc('save_public_third_half_participation_v1',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_participating:participating,p_contribution_mode:contributionMode,p_contribution_amount_cents:contributionAmount,p_contribution_item:contributionItem});
        if(error||data?.saved!==true){savePreference.disabled=false;savePreference.textContent='Réessayer';if(status){status.className='third-half-payment-status error';status.textContent=error?.message||'Ta réponse n’a pas pu être enregistrée.';}return;}
        publicThirdHalfPreference={playerId:pid,data:{...data,updated_at:new Date().toISOString()},loading:false};
        renderPublicThirdHalfRegistration();toast('Participation à la 3e mi-temps enregistrée ✅');
      };
      const savePlan=$('#publicSaveCoolerPlan');if(savePlan)savePlan.onclick=async()=>{
        const contributionMode=$('#publicCoolerContributionMode')?.value||'';
        const contributionAmount=Number($('#publicCoolerContributionAmount')?.value||0);
        const contributionItem=$('#publicCoolerContributionItem')?.value||'';
        savePlan.disabled=true;savePlan.textContent='Enregistrement…';
        const {error}=await sb.rpc('save_my_third_half_plan_v1',{p_tournament_id:regTour.id,p_player_id:pid,p_contribution_mode:contributionMode,p_contribution_amount_cents:contributionAmount,p_contribution_item:contributionItem,p_cooler_player_id:null,p_ice_player_id:null,p_beers_player_id:null});
        savePlan.disabled=false;if(error){savePlan.textContent='Enregistrer ma participation';return toast(error.message);}
        toast('Participation enregistrée ✅');await loadPublicThirdHalfRegistration(true);
      };
      const paymentProvider=$('#publicCoolerProvider'),paymentLink=$('#publicCoolerLink'),paymentAmount=$('#publicCoolerAmount');
      const rememberPaymentDraft=()=>{
        if(!publicThirdHalfPaymentDraft)return;
        publicThirdHalfPaymentDraft.provider=paymentProvider?.value||'';
        publicThirdHalfPaymentDraft.link=paymentLink?.value||'';
        publicThirdHalfPaymentDraft.amount=Number(paymentAmount?.value||0);
        publicThirdHalfPaymentDraft.dirty=true;
        setPublicCoolerPaymentStatus('');
      };
      if(paymentProvider)paymentProvider.onchange=rememberPaymentDraft;
      if(paymentLink)paymentLink.oninput=rememberPaymentDraft;
      if(paymentAmount)paymentAmount.onchange=rememberPaymentDraft;
      const save=$('#publicSaveCoolerLink');if(save)save.onclick=async()=>{
        const provider=$('#publicCoolerProvider')?.value||'',link=$('#publicCoolerLink')?.value.trim()||'',fixed=Number($('#publicCoolerAmount')?.value||0);
        rememberPaymentDraft();
        if(!provider){setPublicCoolerPaymentStatus('Choisis d’abord ta solution de paiement. Le lien saisi est conservé.');$('#publicCoolerProvider')?.focus();return;}
        if(!/^https:\/\/\S+$/i.test(link)){setPublicCoolerPaymentStatus('Ajoute un lien complet commençant par https://.');$('#publicCoolerLink')?.focus();return;}
        if(fixed<50||fixed>500){setPublicCoolerPaymentStatus('Le montant doit rester entre 0,50 € et 5 €.');$('#publicCoolerAmount')?.focus();return;}
        publicThirdHalfPaymentDraft.saving=true;
        save.disabled=true;save.textContent='Enregistrement…';
        setPublicCoolerPaymentStatus('Enregistrement du lien…','pending');
        const {data,error}=await sb.rpc('save_my_third_half_payment_link_v1',{p_tournament_id:regTour.id,p_player_id:pid,p_provider:provider,p_payment_link:link,p_suggested_amount_cents:fixed});
        publicThirdHalfPaymentDraft.saving=false;
        save.disabled=false;
        if(error||data?.saved!==true){
          console.error('save_my_third_half_payment_link_v1',error||data);
          save.textContent=state.payment_link_ready?'Mettre à jour mon lien':'Activer mon lien pour les inscrits';
          setPublicCoolerPaymentStatus(error?.message||'Le lien n’a pas pu être enregistré. Réessaie sans recharger la page.');
          return;
        }
        publicThirdHalfPaymentDraft.dirty=false;
        publicThirdHalfState={...state,provider,payment_link:link,suggested_amount_cents:fixed,status:'open',share_enabled:true,payment_link_ready:true};
        setPublicCoolerPaymentStatus('Lien enregistré. Il est maintenant visible par les autres inscrits.','success');
        renderPublicThirdHalfRegistration();
        await loadPublicThirdHalfRegistration(true);
      };
      registrationPresentation?.updateFlow?.();
    }

    async function loadPublicThirdHalfRegistration(force=false){
      if(!publicThirdHalf||!regTour.third_half_active)return renderPublicThirdHalfRegistration();
      if(!force&&Date.now()-publicThirdHalfLoadedAt<20000)return renderPublicThirdHalfRegistration();
      const revision=publicSupplyRevision;
      const [base,summary]=await Promise.all([window.sweLoadPublicCoolerPayment(token,regTour.id,{refresh:true}),sb.rpc('get_public_third_half_contributions_v1',{p_token:token,p_tournament_id:regTour.id})]);
      if(revision!==publicSupplyRevision)return;
      if(!base.error||!summary.error){publicThirdHalfState={...(base.data||{}),...(!summary.error&&summary.data?summary.data:{})};publicThirdHalfLoadedAt=Date.now();}
      renderPublicThirdHalfRegistration();
    }

    async function refreshPendingCoolerStatus(force=false){
      if(!publicThirdHalfState?.cooler_pending?.length||(!force&&Date.now()-publicThirdHalfLoadedAt<20000))return;
      const revision=publicSupplyRevision;
      const {data,error}=await sb.rpc('get_public_third_half_contributions_v1',{p_token:token,p_tournament_id:regTour.id});
      if(error||!data||publicBootState!==bootState||revision!==publicSupplyRevision)return;
      publicThirdHalfState={...publicThirdHalfState,...data};
      publicThirdHalfLoadedAt=Date.now();
      renderPublicThirdHalfRegistration();
    }

    async function loadPublicThirdHalfPreference(force=false){
      const pid=$('#publicPlayerSelect')?.value||'',seq=++publicThirdHalfPreferenceSeq;
      const reg=registrations.find(r=>r.tournament_id===regTour.id&&String(r.player_id)===String(pid)&&r.present&&r.registration_status!=='cancelled');
      if(!pid||!reg||!publicThirdHalf||!regTour.third_half_active){publicThirdHalfPreference={playerId:pid||null,data:null,loading:false};renderPublicThirdHalfRegistration();return;}
      if(!force&&publicThirdHalfPreference.playerId===pid&&publicThirdHalfPreference.data){renderPublicThirdHalfRegistration();return;}
      publicThirdHalfPreference={playerId:pid,data:null,loading:true};renderPublicThirdHalfRegistration();
      const {data,error}=await sb.rpc('get_public_third_half_participation_v1',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid});
      if(seq!==publicThirdHalfPreferenceSeq||$('#publicPlayerSelect')?.value!==pid)return;
      publicThirdHalfPreference={playerId:pid,data:error?{}:(data||{}),loading:false};renderPublicThirdHalfRegistration();
    }

    function isOwnTeamGuest(row,hostId){
      return teams.some(t=>t.tournament_id===regTour.id&&t.is_preformed===true&&String(t.created_by_player_id)===String(hostId)&&teamPlayers.some(tp=>tp.team_id===t.id&&String(tp.player_id)===String(row.player_id)));
    }
    function publicGuestUsage(hostId){
      const used=registrations.filter(r=>
        r.tournament_id===regTour.id && r.present && r.registration_status!=='cancelled' &&
        String(r.registered_by_player_id||'')===String(hostId||'')
      ).length;
      return {used,remaining:Math.max(0,PUBLIC_GUEST_LIMIT-used)};
    }

    function refreshPublicPlayerSelect(){
      const sel=$('#publicPlayerSelect');
      if(!sel)return;
      const previous=sel.value;
      const registeredIds=new Set(registrations.filter(r=>r.tournament_id===regTour.id&&r.present&&r.registration_status!=='cancelled').map(r=>String(r.player_id)));
      const members=players.filter(x=>x.active&&(x.is_group_member!==false||registeredIds.has(String(x.id)))).sort((a,b)=>a.name.localeCompare(b.name));
      const signature=JSON.stringify(members.map(x=>[x.id,x.name]));
      if(sel.dataset.memberSignature===signature||document.activeElement===sel)return;
      sel.dataset.memberSignature=signature;
      sel.innerHTML='<option value="">Choisis ton nom</option>'+members.map(x=>{
        // La liste reste volontairement simple : le statut et les invités sont affichés juste en dessous après sélection.
        return '<option value="'+x.id+'">'+esc(x.name)+'</option>';
      }).join('');
      if([...sel.options].some(o=>o.value===previous))sel.value=previous;
    }

    const guestDirectories=new Map(),guestCreationStatus=new Map();
    function guestBlocked(host){return guestCreationStatus.get(host)===true}
    function syncGuestNameField(){
      const host=$('#publicPlayerSelect')?.value,blocked=guestBlocked(host);
      const returning=!!$('#publicPreviousGuest')?.value;
      const name=$('#publicGuestName'),member=$('#publicGuestMember');
      name.hidden=returning||blocked;name.disabled=blocked;
      const label=document.querySelector('label[for="publicGuestName"]');
      if(label)label.hidden=returning||blocked;
      const memberLabel=member?.closest('label');
      if(memberLabel){memberLabel.hidden=blocked;memberLabel.style.display=blocked?'none':'';}
      if(blocked){name.value='';member.checked=false;$('#publicGuestPhone').value='';$('#publicGuestPhoneWrap').classList.add('hidden');}
      const guestNote=$('#publicGuestCreationNotice');
      if(guestNote)guestNote.hidden=!blocked;
      const add=$('#publicAddGuest');if(add&&host){const closed=!regTour.registration_open||regTour.status==='finished'||(regTour.format!=='league'&&tournamentDeadlineMs(regTour)!==null&&Date.now()>=tournamentDeadlineMs(regTour));add.disabled=closed||publicGuestUsage(host).remaining<=0||(blocked&&!returning);}
    }
    function renderPreviousGuests(){
      const select=$('#publicPreviousGuest'),wrap=$('#publicPreviousGuestsWrap'),host=$('#publicPlayerSelect')?.value;
      if(!select||!wrap)return;
      let own=$('#publicOwnGuests');if(!own){own=document.createElement('div');own.id='publicOwnGuests';$('#publicAddGuest')?.after(own);}if(own){const area=$('#registrationIdentityGuests');if(area&&own.parentElement!==area)area.prepend(own);own.replaceChildren();for(const row of registrations.filter(r=>r.tournament_id===regTour.id&&r.present&&r.registration_status!=='cancelled'&&String(r.registered_by_player_id)===String(host)&&!isOwnTeamGuest(r,host))){const person=players.find(p=>p.id===row.player_id),wrapper=document.createElement('div'),line=document.createElement('div'),b=document.createElement('button');wrapper.dataset.sweGuestPlayerId=String(row.player_id);wrapper.className='swe-guest-registration-row';line.style.cssText='display:grid;grid-template-columns:minmax(0,1fr) 160px;align-items:center;gap:12px;margin:8px 0;width:100%;';const guestName=document.createElement('span');guestName.textContent=person?.name||'Invité';guestName.style.cssText='min-width:0;overflow-wrap:anywhere;';line.append(guestName);b.type='button';b.textContent='Retirer cet invité';b.style.cssText='width:100%;min-height:44px;margin:0;box-sizing:border-box;';b.onclick=async()=>{if(!confirm('Retirer '+(person?.name||'cet invité')+' du tournoi ?'))return;b.disabled=true;const result=await sb.rpc('public_remove_own_tournament_guest',{p_token:token,p_tournament_id:regTour.id,p_host_player_id:host,p_guest_player_id:row.player_id});if(result.error){b.disabled=false;guestFeedback(result.error.message);return}await refreshPublicRegistration();};line.append(b);wrapper.append(line);own.append(wrapper);}}
      if(host&&!guestDirectories.has(host)){
        guestDirectories.set(host,null);
        sb.rpc('previous_registration_guests',{p_token:token,p_host:host}).then(({data,error})=>{
          if(error){guestDirectories.delete(host);return;}
          guestDirectories.set(host,data||[]);
          if($('#publicPlayerSelect')?.value===host)renderPreviousGuests();
        });
      }
      if(host&&!guestCreationStatus.has(host)){
        guestCreationStatus.set(host,null);
        sb.rpc('public_guest_creation_status_v1',{p_token:token,p_tournament_id:regTour.id,p_host_player_id:host}).then(({data,error})=>{
          if(error){guestCreationStatus.delete(host);return;}
          guestCreationStatus.set(host,data===true);
          if($('#publicPlayerSelect')?.value===host)renderPreviousGuests();
        }).catch(()=>guestCreationStatus.delete(host));
      }
      const previous=guestDirectories.get(host)||[],blocked=guestBlocked(host);
      wrap.classList.toggle('hidden',!previous.length&&!blocked);
      let guestNote=$('#publicGuestCreationNotice');if(!guestNote){guestNote=document.createElement('p');guestNote.id='publicGuestCreationNotice';guestNote.className='muted';guestNote.style.cssText='padding:10px;border:1px solid #e8c882;background:#fff7e2;border-radius:10px;color:#754d0e;font-weight:650';guestNote.textContent='La création de nouveaux invités est désactivée pour ce profil. Sélectionne un joueur déjà enregistré ou contacte l’administrateur.';select.after(guestNote);}
      guestNote.hidden=!blocked;
      const old=select.value;
      const options=own=>previous.filter(p=>p.own===own).map(p=>{
        const present=registrations.some(r=>r.tournament_id===regTour.id&&r.player_id===p.id&&r.present&&r.registration_status!=='cancelled');
        return '<option value="'+esc(p.id)+'" data-name="'+esc(p.name)+'" '+(present?'disabled':'')+'>'+esc(p.name)+(present?' — déjà inscrit':'')+'</option>';
      }).join('');
      const group=(label,items)=>items?'<optgroup label="'+label+'">'+items+'</optgroup>':'';
      const html='<option value="">'+(blocked?'Choisir un invité déjà enregistré':'Ajouter un nouvel invité')+'</option>'+group('Mes anciens invités',options(true))+group('Autres invités du groupe',options(false));
      if(select.innerHTML!==html){select.innerHTML=html;if([...select.options].some(o=>o.value===old&&!o.disabled))select.value=old;}
      syncGuestNameField();
      document.dispatchEvent(new Event('swe:public-guest-rows'));
    }
    $('#publicPreviousGuest').onchange=()=>{
      $('#publicGuestName').value='';
      syncGuestNameField();
      const level=$('#publicGuestName').nextElementSibling?.querySelector('select');if(level)level.value='';
      if($('#publicPreviousGuest').value){$('#publicGuestMember').checked=false;$('#publicGuestPhone').value='';$('#publicGuestPhoneWrap').classList.add('hidden');}
    };
    $('#publicGuestName').addEventListener('input',()=>{$('#publicPreviousGuest').value='';});
    function updateSelectedRegistrationStatus(){
      renderPreviousGuests();
      const pid=$('#publicPlayerSelect')?.value;
      const status=$('#publicSelectedStatus');
      if(!status)return;
      const contactButton=$('#publicUpdateRegistrationContact150');if(contactButton)contactButton.hidden=true;
      if(!pid){status.textContent='Choisis ton nom pour voir ton statut et le nombre d’invités qu’il te reste.';return}
      const reg=registrations.find(r=>r.tournament_id===regTour.id&&String(r.player_id)===String(pid)&&r.present);
      if(contactButton)contactButton.hidden=!reg||!regTour.registration_open||regTour.status==='finished'||(tournamentDeadlineMs(regTour)!==null&&Date.now()>=tournamentDeadlineMs(regTour));
      const cancelledReg=registrations.find(r=>r.tournament_id===regTour.id&&String(r.player_id)===String(pid)&&!r.present&&r.registration_status==='cancelled');
      const usage=publicGuestUsage(pid);
      const inviteText=usage.remaining>0
        ?' • '+usage.used+'/'+PUBLIC_GUEST_LIMIT+' invitations utilisées (tous modes) — '+usage.remaining+' restant'+(usage.remaining>1?'s':'')+'.'
        :' • '+usage.used+'/'+PUBLIC_GUEST_LIMIT+' invitations utilisées (tous modes) — aucune invitation restante.';
      if(!reg){
        status.textContent=(cancelledReg
          ?'🔴 Tu t’es désinscrit de ce Swé. Tu peux te réinscrire tant que les inscriptions sont ouvertes.'
          :(regTour.format==='league'
            ?'⚪ Tu n’es pas encore inscrit à ce Swé.'
            :'⚪ Tu ne participes pas actuellement. Tu peux quand même inviter quelqu’un ci-dessous sans t’inscrire.'))+inviteText;
      }else{
        const assignedTeamIds=new Set(teams.filter(t=>t.tournament_id===regTour.id).map(t=>t.id));
        const inTeam=teamPlayers.some(tp=>String(tp.player_id)===String(pid)&&assignedTeamIds.has(tp.team_id));
        const when=publicRegistrationDateTime(reg.registered_at);
        status.textContent=((reg.registration_status==='waitlist'||reg.is_substitute)
          ?(reg.registration_status==='waitlist'?'🟠 Tu es sur liste d’attente.':crownDedicatedReserves(regTour)?'🟠 Tu es confirmé en tant que remplaçant attitré.':'🟠 Tu es déjà inscrit comme remplaçant pour compléter la prochaine équipe.')
          :(inTeam?'🟢 Tu es déjà inscrit dans une équipe.':'🟢 Tu es déjà inscrit et confirmé.'))+(when?' • Inscription : '+when:'')+inviteText;
      }
      const addGuestBtn=$('#publicAddGuest');
      if(addGuestBtn){
        addGuestBtn.disabled=usage.remaining<=0||(guestBlocked(pid)&&!$('#publicPreviousGuest')?.value)||!regTour.registration_open||regTour.status==='finished'||(regTour.format!=='league'&&tournamentDeadlineMs(regTour)!==null&&Date.now()>=tournamentDeadlineMs(regTour));
        addGuestBtn.textContent=usage.remaining<=0
          ?'Limite de 5 invités atteinte'
          :'+ Ajouter mon invité ('+usage.remaining+' restant'+(usage.remaining>1?'s':'')+')';
      }
    }
    let publicPaymentSeq=0;
    let publicPaymentCache={playerId:null,status:null,html:null,bg:null,border:null,hidden:false};
    let publicPaymentLoadingFor=null;
    bootState.openCaptainPayment=async pid=>{
      if(bootState.teamPayer!==pid){++publicPaymentSeq;publicPaymentLoadingFor=null;publicPaymentCache={playerId:null,status:null,html:null,hidden:false};}
      bootState.teamPayer=pid;
      await renderPublicPaymentBox();
    };
    bootState.resetCaptainPayment=()=>{
      if(!bootState.teamPayer)return;
      bootState.teamPayer=null;
      ++publicPaymentSeq;
      publicPaymentLoadingFor=null;
      publicPaymentCache={playerId:null,status:null,html:null,hidden:false};
      const box=$('#publicCaptainPaymentBox');if(box){box.replaceChildren();box.className='hidden';}
      if($('#publicPlayerSelect')?.value)renderPublicPaymentBox();
    };
    let publicStripeConfirmLastAt=0;
    let publicStripeConfirmRunning=false;
    async function confirmPublicStripePayment(pid,sessionId=null,force=false){
      if(!pid||publicStripeConfirmRunning)return false;
      const now=Date.now();
      if(!force&&now-publicStripeConfirmLastAt<20000)return false;
      publicStripeConfirmLastAt=now;publicStripeConfirmRunning=true;
      try{
        const {data,error}=await sb.functions.invoke('stripe-confirm-entry-payment',{body:{public_token:token,tournament_id:regTour.id,player_id:pid,session_id:sessionId||null}});
        if(error||data?.error)return false;
        if(data?.paid){
          publicPaymentCache={playerId:null,status:null,html:null,bg:null,border:null};
          return true;
        }
        return false;
      }catch(_e){return false;}finally{publicStripeConfirmRunning=false;}
    }
    const publicMoney=cents=>(Number(cents||0)/100).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
    function publicOnsitePriceLabel(){
      const cents=regTour.onsite_entry_fee_cents;
      return cents!=null&&Number.isFinite(Number(cents))&&Number(cents)>=0?publicMoney(cents):'Tarif à confirmer auprès du complexe';
    }
    function applyPublicPaymentView(box,html,bg,border){
      box.className='player';
      box.style.background=bg||'#f8fbff';
      box.style.border=border||'1px solid #cbdcf5';
      if(box.innerHTML!==html)box.innerHTML=html;
    }
    function hidePublicPaymentView(box,pid,status){
      publicPaymentCache={playerId:pid,status,html:'',bg:null,border:null,hidden:true};
      box.className='hidden';
      if(box.innerHTML)box.innerHTML='';
    }
    async function renderPublicPaymentBox(options={}){
      const captain=bootState.teamPayer;
      const box=$(captain?'#publicCaptainPaymentBox':'#publicPaymentBox');
      if(!box)return;
      const pid=captain||$('#publicPlayerSelect')?.value;
      if(!pid||regTour.status==='finished'){++publicPaymentSeq;publicPaymentLoadingFor=null;publicPaymentCache={playerId:null,status:null,html:null,bg:null,border:null};box.className='hidden';box.innerHTML='';return;}
      const reg=registrations.find(r=>r.tournament_id===regTour.id&&String(r.player_id)===String(pid)&&r.present);
      if(!reg && !captain){
        ++publicPaymentSeq;publicPaymentLoadingFor=null;
        publicPaymentCache={playerId:null,status:null,html:null,bg:null,border:null};box.className='hidden';box.innerHTML='';return;
      }
      if(!captain&&liveSheet?.openPayment&&liveSheet.canPay()&&reg&&!reg.is_substitute&&reg.registration_status==='confirmed'&&!reg.online_paid&&!reg.manual_paid_at){
        hidePublicPaymentView(box,pid,null);return;
      }
      if(publicPaymentLoadingFor===pid)return;
      const seq=++publicPaymentSeq;
      const samePlayer=publicPaymentCache.playerId===pid&&(publicPaymentCache.hidden||publicPaymentCache.html);
      if(samePlayer){
        if(publicPaymentCache.hidden){box.className='hidden';if(box.innerHTML)box.innerHTML='';}
        else applyPublicPaymentView(box,publicPaymentCache.html,publicPaymentCache.bg,publicPaymentCache.border);
      }else if(!options.backgroundRefresh){
        applyPublicPaymentView(box,'<b>💳 Paiement de la participation</b><div class="muted" style="margin-top:5px">Vérification du statut…</div>','#f8fbff','1px solid #cbdcf5');
      }
      publicPaymentLoadingFor=pid;
      try{
        const [{data,error},{data:choiceData,error:choiceError}]=await Promise.all([
          sb.rpc('public_tournament_payment_status',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid}),
          sb.rpc('public_tournament_payment_choice_status',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid})
        ]);
        if(seq!==publicPaymentSeq||(bootState.teamPayer||$('#publicPlayerSelect')?.value)!==pid||!box.isConnected)return;
        if(error||choiceError||choiceData?.available===false && choiceData.reason==='not_registered'){
          if(samePlayer&&publicPaymentCache.hidden)return;
          publicPaymentCache={playerId:null,status:null,html:null,bg:null,border:null,hidden:false};
          applyPublicPaymentView(box,'<b>💳 Paiement de la participation</b><div class="muted" style="margin-top:5px">Statut indisponible pour le moment.</div>','#f8fbff','1px solid #cbdcf5');return;
        }
        const st=data||{};
        const preference=choiceData?.payment_preference;
        const choices=revolutChoices(regTour);
        const savedExtra=Number(choiceData?.cooler_choice_cents??choices[0]??0);
        const paymentSettled=!!(choiceData?.manual_paid_at||st.payment_status==='paid'||reg?.online_paid);
        const extra=paymentSettled?savedExtra:(choices.includes(savedExtra)?savedExtra:(choices[0]??0));
        const fee=Number(regTour.entry_fee_cents||0);
        const method=preference==='online'?'En ligne':preference==='onsite'?'Sur place':'';
        const formula=extra?'Ta place + '+publicMoney(extra)+' de participation à la glacière':'Tournoi uniquement';
        const recap='<p><b>'+formula+' · '+publicMoney(fee+extra)+'</b></p>'+(method?'<p>Mode choisi : <strong>'+method+'</strong></p>':'');
        const direct=regTour.admin_payment_link_enabled && regTour.admin_payment_provider==='Revolut';
        if(direct && (choiceData?.manual_paid_at || st.payment_status==='paid' || reg?.online_paid)){
          const html='<strong>✅ Paiement confirmé</strong>'+recap;
          publicPaymentCache={playerId:pid,status:st,html,bg:'#eef8f2',border:'1px solid #b7dfc4'};
          applyPublicPaymentView(box,html,publicPaymentCache.bg,publicPaymentCache.border);
          return;
        }
        const isTeamCaptain=!!captain||teams.some(t=>t.tournament_id===regTour.id&&t.is_preformed&&t.created_by_player_id===pid);
        if(st.reason==='waitlist'||reg?.registration_status==='waitlist'||(isTeamCaptain&&reg?.is_substitute)){
          const html='<b>🟠 Paiement en attente de confirmation</b><div class="muted" style="margin-top:5px;line-height:1.6">Tu es actuellement remplaçant. Le paiement sera proposé automatiquement lorsqu’une place confirmée se libérera.</div>';
          publicPaymentCache={playerId:pid,status:st,html,bg:'#fff8e8',border:'1px solid #f2d18a'};applyPublicPaymentView(box,html,publicPaymentCache.bg,publicPaymentCache.border);
          return;
        }
        if(regTour.admin_payment_link_enabled && regTour.admin_payment_provider==='Revolut' && /^https:\/\/revolut\.me\/[a-zA-Z0-9_-]+\/?$/.test(regTour.admin_payment_link||'') && st.payment_status!=='paid' && !choiceData?.manual_paid_at){

 const saved=choiceData?.available && method;
 const html=(saved?'<div><strong>✅ Inscription enregistrée</strong>'+recap+'<p><b>'+(preference==='online'?'⏳ Paiement en attente de validation':'Paiement à régler sur place')+'</b></p>'+(preference==='online'?'<p>Si tu as déjà payé, attends la validation de l’organisateur.</p>':'')+'</div><details'+(captain&&preference==='onsite'?' open':'')+'><summary>Revoir mes options de paiement</summary>':'')+'<div style="padding:6px"><h3 style="margin:0 0 8px">💳 Règle ta participation</h3><p style="margin:0 0 14px">Tournoi : <b>'+publicMoney(fee)+'</b></p><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">'+revolutChoices(regTour).map((n,i)=>(i===1?'<h4 style="grid-column:1/-1;margin:8px 0 0">🧊 Glacière de la 3e mi-temps</h4>':'')+'<button type="button" data-swe-extra="'+n+'" aria-pressed="'+(n===extra)+'" style="'+(i===0?'grid-column:1/-1;':'')+'min-height:84px;border:2px solid '+(n===extra?'#16734e':'#cbd5e1')+';border-radius:12px;background:'+['#e7f6ee','#e3f2ff','#fff0d6','#eee5ff'][i?1+(i-1)%3:0]+';color:'+['#16634b','#185a99','#985a0a','#6741a5'][i?1+(i-1)%3:0]+';padding:10px;text-align:center"><strong style="display:block;font-size:1.3rem">'+publicMoney(fee+n)+'</strong><span style="font-size:.8rem">'+(n?'Ta place + '+publicMoney(n)+' de participation à la glacière':'⚽ Tournoi uniquement')+'</span></button>').join('')+'</div><div style="margin:16px 0;display:flex;justify-content:space-between;align-items:center"><b>Total à régler</b><strong id="sweRevolutTotal" style="font-size:1.5rem">'+publicMoney(fee+extra)+'</strong></div><button type="button" id="sweRevolutPay" data-amount="'+(fee+extra)+'" aria-pressed="'+(preference==='online')+'" style="display:block;width:100%;background:#126b4c;color:white;border-radius:12px;padding:14px;text-align:center;text-decoration:none;font-weight:800">Payer en ligne</button><button type="button" id="sweRevolutOnsite" aria-pressed="'+(preference==='onsite')+'" style="display:flex;justify-content:center;align-items:center;text-align:center;width:100%;margin-top:10px;padding:12px;border:1px solid #94a3b8;border-radius:12px;background:white;color:#142b25;font-weight:700">🏟️ Payer sur place</button><p id="sweRevolutFeedback" class="muted" style="margin-top:10px">'+(choiceData?.payment_preference==='online'?'Paiement en attente de validation par l’organisateur.':'Ton inscription sera enregistrée avant l’ouverture du paiement.')+'</p></div>'+(saved?'</details>':'');
 publicPaymentCache={playerId:pid,status:st,html,bg:'#f8fbff',border:'1px solid #cbdcf5'};
 applyPublicPaymentView(box,html,publicPaymentCache.bg,publicPaymentCache.border);
 box.querySelectorAll('[data-swe-extra]').forEach(btn=>btn.onclick=()=>{const n=Number(btn.dataset.sweExtra),total=fee+n;box.querySelectorAll('[data-swe-extra]').forEach(x=>{const selected=x===btn;x.setAttribute('aria-pressed',String(selected));x.style.borderColor=selected?'#16734e':'#cbd5e1';x.style.boxShadow=selected?'0 0 0 2px #16734e':'none';});box.querySelector('#sweRevolutTotal').textContent=publicMoney(total);const link=box.querySelector('#sweRevolutPay');link.dataset.amount=String(total);});
 box.querySelector('#sweRevolutPay').onclick=e=>payRegisteredPlayerOnline(e.currentTarget,box.querySelector('#sweRevolutFeedback'),pid,fee);
 box.querySelector('#sweRevolutOnsite').onclick=async()=>{if(!revolutChoices(regTour).includes(Number(box.querySelector('#sweRevolutPay').dataset.amount)-fee)){box.querySelector('#sweRevolutFeedback').textContent='Les options ont changé. Actualise la page.';return;}const {error}=await sb.rpc('public_set_tournament_payment_preference',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_preference:'onsite',p_cooler_cents:Number(box.querySelector('#sweRevolutPay').dataset.amount)-fee});box.querySelector('#sweRevolutFeedback').textContent=error?'Impossible d’enregistrer le choix : '+error.message:'Paiement sur place choisi. La réception sera confirmée par l’organisateur.';if(!error){await refreshPublicRegistration();await renderPublicPaymentBox({skipStripeReconcile:true});}};

 return;
}
if(st.reason==='online_disabled' && isTeamCaptain && fee>0){
          const settled=!!choiceData?.manual_paid_at||!!reg?.manual_paid_at||reg?.online_paid;
          const onsite=preference==='onsite';
          const html=settled?'<strong>✅ Paiement confirmé</strong>':onsite?'<strong>À régler sur place</strong><p>Ta place est à régler sur place.</p>':'<b>Ta place · '+publicMoney(fee)+'</b><p>Le règlement se fait sur place.</p><button type="button" data-captain-onsite>Payer sur place</button>';
          publicPaymentCache={playerId:pid,status:st,html};applyPublicPaymentView(box,html);
          const button=box.querySelector('[data-captain-onsite]');
          if(button)button.onclick=async()=>{button.disabled=true;const {error}=await sb.rpc('public_set_tournament_payment_preference',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_preference:'onsite',p_cooler_cents:extra});if(error){button.disabled=false;toast(error.message);return;}await refreshPublicRegistration();await renderPublicPaymentBox({skipStripeReconcile:true});};
          return;
        }
        if(st.reason==='online_disabled'){hidePublicPaymentView(box,pid,st);return;}if(st.reason==='free'||Number(st.entry_fee_cents||0)<=0){hidePublicPaymentView(box,pid,st);return;}
        if(st.payment_status==='paid'){
          const html='<b>✅ Participation payée en ligne</b><div class="muted" style="margin-top:5px">Paiement confirmé par Stripe'+(st.paid_at?' • '+new Date(st.paid_at).toLocaleString('fr-FR',{timeZone:'America/Martinique',dateStyle:'short',timeStyle:'short'}):'')+'.</div>';
          publicPaymentCache={playerId:pid,status:st,html,bg:'#eef8f2',border:'1px solid #b7dfc4'};applyPublicPaymentView(box,html,publicPaymentCache.bg,publicPaymentCache.border);
          return;
        }
        const choice=choiceData||{};
        if(choice.manual_paid_at){
          const html='<b>✅ Participation payée sur place</b><div class="muted" style="margin-top:5px">Le complexe a confirmé la réception de ton paiement'+(choice.manual_paid_at?' • '+new Date(choice.manual_paid_at).toLocaleString('fr-FR',{timeZone:'America/Martinique',dateStyle:'short',timeStyle:'short'}):'')+'.</div>';
          publicPaymentCache={playerId:pid,status:st,html,bg:'#eef8f2',border:'1px solid #b7dfc4'};applyPublicPaymentView(box,html,publicPaymentCache.bg,publicPaymentCache.border);
          return;
        }
        if(choice.payment_preference==='onsite'){
          const html='<b>🏟️ Paiement sur place choisi</b><div style="margin-top:7px">Tarif public sur place : <b style="font-size:1.05rem">'+publicOnsitePriceLabel()+'</b></div><div class="muted" style="margin-top:5px">Ton inscription est enregistrée. Le complexe confirmera ton paiement lorsqu’il le recevra.</div><button id="publicSwitchOnline" style="width:100%;margin-top:10px">💳 Finalement payer en ligne</button>';
          publicPaymentCache={playerId:pid,status:st,html,bg:'#fff8e8',border:'1px solid #f2d18a'};applyPublicPaymentView(box,html,publicPaymentCache.bg,publicPaymentCache.border);
          box.querySelector('#publicSwitchOnline').onclick=async()=>{await sb.rpc('public_set_tournament_payment_preference',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_preference:'online'});publicPaymentCache={playerId:null,status:null,html:null,bg:null,border:null};await renderPublicPaymentBox({skipStripeReconcile:true});};
          return;
        }
        if(!st.available){
          const html='<b>💳 Paiement en ligne momentanément indisponible</b><div class="muted" style="margin-top:5px">L’organisateur finalise actuellement la configuration des paiements.</div>';
          publicPaymentCache={playerId:pid,status:st,html,bg:'#fff8e8',border:'1px solid #f2d18a'};applyPublicPaymentView(box,html,publicPaymentCache.bg,publicPaymentCache.border);
          return;
        }
        const pending=['created','pending'].includes(String(st.payment_status||''));
        if(pending&&!options.skipStripeReconcile){
          // Réconciliation silencieuse : une actualisation ou un joueur déjà sélectionné
          // ne doit jamais déclencher un popup de confirmation.
          confirmPublicStripePayment(pid,null,false).then(async paid=>{if(paid){await renderPublicPaymentBox({skipStripeReconcile:true});}});
        }
        const html='<div><b style="font-size:1.02rem">💶 Comment veux-tu payer ?</b><div class="muted" style="margin-top:5px">Choisis ton mode de paiement pour cette inscription.</div></div>'+
          '<div class="grid g2" style="gap:9px;margin-top:12px">'+
            '<button id="publicPayEntry" class="primary" style="min-height:64px"><span style="font-size:1.05rem">💳 Payer en ligne</span><br><span style="font-size:.76rem;font-weight:700">Gagner du temps • sécurisé par Stripe</span></button>'+
            '<button id="publicPayOnsite" style="min-height:64px;background:#fff;border:2px solid #178a43;color:#126b34"><span style="font-size:1.05rem">🏟️ Payer sur place</span><br><span style="font-size:.76rem;font-weight:700">'+publicOnsitePriceLabel()+' tarif public</span></button>'+
          '</div>'+
          '<div style="margin-top:12px;padding:10px;border-radius:12px;background:#fff;border:1px solid #e4e8ee"><div style="font-weight:850;font-size:.88rem">Paiement en ligne accepté</div><div class="muted" style="font-size:.70rem;line-height:1.35;margin:3px 0 8px">Selon ton appareil, ton navigateur et les moyens de paiement disponibles sur Stripe.</div><div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px">'+
            '<div style="border:1px solid #dfe4ea;border-radius:10px;padding:8px 5px;text-align:center;background:#fff"><div style="display:flex;align-items:center;justify-content:center;gap:6px;height:28px"><span style="font-weight:950;font-size:.72rem;background:#1434CB;color:#fff;border-radius:4px;padding:3px 5px;font-style:italic">VISA</span><span aria-label="Mastercard" style="display:inline-flex;align-items:center"><i style="display:inline-block;width:15px;height:15px;border-radius:50%;background:#EB001B;margin-right:-5px"></i><i style="display:inline-block;width:15px;height:15px;border-radius:50%;background:#F79E1B;opacity:.92"></i></span></div><div class="muted" style="font-size:.67rem">Carte bancaire</div></div>'+
            '<div style="border:1px solid #dfe4ea;border-radius:10px;padding:8px 5px;text-align:center;background:#fff"><div style="height:28px;display:flex;align-items:center;justify-content:center"><img src="https://upload.wikimedia.org/wikipedia/commons/b/b0/Apple_Pay_logo.svg" alt="Apple Pay" style="display:block;max-width:58px;max-height:24px;width:auto;height:auto"></div><div class="muted" style="font-size:.67rem">Apple Pay</div></div>'+
            '<div style="border:1px solid #dfe4ea;border-radius:10px;padding:8px 5px;text-align:center;background:#fff"><div style="height:28px;display:flex;align-items:center;justify-content:center"><img src="https://upload.wikimedia.org/wikipedia/commons/f/f2/Google_Pay_Logo.svg" alt="Google Pay" style="display:block;max-width:64px;max-height:24px;width:auto;height:auto"></div><div class="muted" style="font-size:.67rem">Google Pay</div></div>'+
            '<div style="border:1px solid #dfe4ea;border-radius:10px;padding:8px 5px;text-align:center;background:#fff"><div style="height:28px;display:flex;align-items:center;justify-content:center"><img src="https://upload.wikimedia.org/wikipedia/commons/7/73/Revolut_logo.svg" alt="Revolut Pay" style="display:block;max-width:72px;max-height:22px;width:auto;height:auto"></div><div class="muted" style="font-size:.67rem">Revolut Pay</div></div>'+
          '</div></div>'+
          (pending?'<div class="muted" style="margin-top:8px">Un paiement en ligne a déjà été commencé mais n’est pas encore confirmé.</div>':'')+
          '<div class="muted" style="margin-top:8px;font-size:.76rem;text-align:center">✨ Paiement en ligne pour gagner du temps, ou paiement sur place au tarif public du complexe.</div>';
        publicPaymentCache={playerId:pid,status:st,html,bg:'#f8fbff',border:'1px solid #cbdcf5'};
        applyPublicPaymentView(box,html,publicPaymentCache.bg,publicPaymentCache.border);
        box.querySelector('#publicPayEntry').onclick=async()=>{
          const b=box.querySelector('#publicPayEntry');if(!b)return;b.disabled=true;b.textContent='Ouverture du paiement…';
          await sb.rpc('public_set_tournament_payment_preference',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_preference:'online'});
          const u=new URL(location.href);u.searchParams.delete('stripe');u.searchParams.delete('session_id');u.searchParams.delete('pay_player');
          const sep=u.search?'&':'?';
          const success=u.toString()+sep+'stripe=success&pay_player='+encodeURIComponent(pid)+'&session_id={CHECKOUT_SESSION_ID}';
          const cancel=u.toString()+sep+'stripe=cancel&pay_player='+encodeURIComponent(pid);
          const {data:checkout,error:checkoutError}=await sb.functions.invoke('stripe-create-entry-checkout',{body:{public_token:token,tournament_id:regTour.id,player_id:pid,success_url:success,cancel_url:cancel}});
          if(checkoutError||checkout?.error){b.disabled=false;b.textContent='💳 Payer '+publicMoney(st.total_cents);return toast(checkout?.error||checkoutError?.message||'Impossible d’ouvrir le paiement.');}
          if(checkout?.url)location.href=checkout.url;
          else{b.disabled=false;b.textContent='💳 Payer en ligne';toast('Lien de paiement indisponible.');}
        };
        const onsiteBtn=box.querySelector('#publicPayOnsite');
        if(onsiteBtn)onsiteBtn.onclick=async()=>{
          onsiteBtn.disabled=true;onsiteBtn.textContent='Enregistrement…';
          const {error}=await sb.rpc('public_set_tournament_payment_preference',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_preference:'onsite'});
          if(error){onsiteBtn.disabled=false;onsiteBtn.textContent='🏟️ Payer sur place';return toast(error.message);}
          publicPaymentCache={playerId:null,status:null,html:null,bg:null,border:null};
          toast('Paiement sur place enregistré ✅');
          await renderPublicPaymentBox({skipStripeReconcile:true});
        };
      }catch(e){
        if(seq===publicPaymentSeq&&!publicPaymentCache.html&&!publicPaymentCache.hidden)applyPublicPaymentView(box,'<b>💳 Paiement de la participation</b><div class="muted" style="margin-top:5px">Statut indisponible pour le moment.</div>','#f8fbff','1px solid #cbdcf5');
      }finally{
        if(seq===publicPaymentSeq&&publicPaymentLoadingFor===pid)publicPaymentLoadingFor=null;
      }
    }

    function renderTeamInvitationDecision(){
      const box=$('#publicTeamInvitationDecision');
      const pid=$('#publicPlayerSelect')?.value;
      if(!box)return;
      const inv=teamInvitations.find(i=>i.tournament_id===regTour.id&&String(i.player_id)===String(pid||'')&&i.status==='pending');
      if(!inv){box.className='hidden';box.style.display='none';box.innerHTML='';return}
      const team=teams.find(t=>String(t.id)===String(inv.team_id));
      const inviter=players.find(pl=>String(pl.id)===String(inv.invited_by_player_id||''));
      box.className='player';
      box.style.display='block';
      box.style.background='#fff8e8';box.style.border='1px solid #f2d18a';
      box.innerHTML='<b>👥 Proposition d’équipe</b><div class="muted" style="margin-top:5px;line-height:1.6">'+
        (inviter?'<b>'+esc(inviter.name)+'</b> t’a proposé de rejoindre ':'Tu as été ajouté à ')+
        '<b>'+esc(team?.name||'cette équipe')+'</b>. Tu restes libre de choisir : si tu refuses, ton inscription est conservée en <b>Équipe aléatoire</b>.</div>'+
        '<div class="row" style="margin-top:10px"><button id="acceptTeamInvitation" class="primary">✅ Accepter l’équipe</button><button id="declineTeamInvitation">🎲 Refuser / équipe aléatoire</button></div>';
      $('#acceptTeamInvitation').onclick=async()=>{
        const b=$('#acceptTeamInvitation');b.disabled=true;
        const {error}=await registerWithCooler('public_respond_team_invitation',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_accept:true});
        b.disabled=false;if(error)return toast(error.message);

        toast('Équipe acceptée ✅');await refreshPublicRegistration();
      };
      $('#declineTeamInvitation').onclick=async()=>{
        const b=$('#declineTeamInvitation');b.disabled=true;
        const {error}=await sb.rpc('public_respond_team_invitation',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_accept:false});
        b.disabled=false;if(error)return toast(error.message);
        toast('Tu restes en Équipe aléatoire 🎲');await refreshPublicRegistration();
      };
    }
    refreshPublicPlayerSelect();
    $('#publicPlayerSelect').onchange=()=>{updateSelectedRegistrationStatus();renderTeamInvitationDecision();renderPublicPaymentBox();loadPublicThirdHalfPreference();};
    const payPlayerFromUrl=publicParams.get('pay_player');
    if(payPlayerFromUrl&&[...$('#publicPlayerSelect').options].some(o=>o.value===payPlayerFromUrl))$('#publicPlayerSelect').value=payPlayerFromUrl;
    updateSelectedRegistrationStatus();
    renderTeamInvitationDecision();
    loadPublicThirdHalfRegistration(true);
    loadPublicThirdHalfPreference();
    const stripeReturn=publicParams.get('stripe');
    const stripeSessionId=publicParams.get('session_id');
    if(stripeReturn==='success'&&payPlayerFromUrl){
      // Le popup Stripe n'est autorisé qu'une seule fois pour une vraie session de retour Checkout.
      // Le joueur sélectionné, les rafraîchissements automatiques et les réouvertures de page restent silencieux.
      const returnKey='swe_stripe_return_seen_'+String(stripeSessionId||'no-session');
      const alreadyShown=sessionStorage.getItem(returnKey)==='1';
      if(!alreadyShown){
        sessionStorage.setItem(returnKey,'1');
        toast('Paiement envoyé ✅ Vérification auprès de Stripe…');
      }
      confirmPublicStripePayment(payPlayerFromUrl,stripeSessionId,true).then(async paid=>{
        await renderPublicPaymentBox({skipStripeReconcile:true});
        if(!alreadyShown){
          if(paid)toast('✅ Paiement confirmé par Stripe');
          else toast('Paiement reçu par Stripe, confirmation en cours…');
        }
        // Nettoie immédiatement les paramètres Stripe pour empêcher tout nouveau popup
        // lors d'un refresh, d'un changement de joueur ou d'un retour arrière.
        try{
          const clean=new URL(location.href);
          clean.searchParams.delete('stripe');
          clean.searchParams.delete('session_id');
          clean.searchParams.delete('pay_player');
          history.replaceState({},'',clean.toString());
        }catch(_e){}
      });
    }else{
      renderPublicPaymentBox();
    }
    if(stripeReturn==='cancel')toast('Paiement annulé. Tu peux le reprendre quand tu veux.');
    $('#publicGuestMember').onchange=()=>{
      const wrap=$('#publicGuestPhoneWrap');
      const phone=$('#publicGuestPhone');
      if($('#publicGuestMember').checked){
        wrap.classList.remove('hidden');
        setTimeout(()=>phone.focus(),50);
      }else{
        wrap.classList.add('hidden');
        phone.value='';
      }
    };

    let currentRefresh=null, refreshAfterWrite=false;
    let publicLastRefreshAt=Date.now(),lastFullRegistrationReadAt=publicLastRefreshAt;
    function publicFormInUse(){
      if(document.hidden || document.querySelector('#sweFinalizeRegistration[open],.swe-guest-rating-item[data-dirty="true"]'))return true;
      // The team editor updates only its roster and preserves its current draft.
      if(window.__swePublicTeamEditing && !$('#publicTeamBuilderCard')?.classList.contains('hidden'))return false;
      return !!document.activeElement?.closest('#publicView input,#publicView select,#publicView textarea,.swe-guest-rating-item') ||
        !!($('#publicGuestName')?.value || $('#publicPreviousGuest')?.value || $('#publicNewPlayerName')?.value ||
           $('#publicTeamCode')?.value || publicThirdHalfPaymentDraft?.dirty || publicThirdHalfPreference.dirty);
    }
    let publicSnapshotSignature='';
    const ordered=rows=>rows.map(row=>JSON.stringify(row)).sort();
    const publicSnapshotFingerprint=snapshot=>{
      const currentTeams=(snapshot.teams||[]).filter(t=>String(t.tournament_id)===String(regTour?.id));
      const currentTeamIds=new Set(currentTeams.map(t=>String(t.id)));
      const currentMatches=(snapshot.matches||[]).filter(m=>m.tournament_id===regTour.id);
      const matchIds=new Set(currentMatches.map(m=>m.id));
      return JSON.stringify({
      previousMvp:snapshot.previous_mvp??null,
      tournament:(snapshot.tournaments||[]).find(t=>String(t.id)===String(regTour?.id))||null,
      completed:ordered((snapshot.tournaments||[]).filter(t=>t.status==='finished').map(t=>[t.id,t.tournament_date])),
      players:ordered((snapshot.players||[]).map(p=>[p.id,p.name,p.active,p.is_group_member,p.guest_of_player_id,p.photo_url,p.avatar_url])),
      registrations:ordered((snapshot.tournament_players||[]).filter(r=>String(r.tournament_id)===String(regTour?.id))),
      teams:ordered(currentTeams),
      teamPlayers:ordered((snapshot.team_players||[]).filter(tp=>currentTeamIds.has(String(tp.team_id)))),
      invitations:ordered((snapshot.team_player_invitations||[]).filter(i=>String(i.tournament_id)===String(regTour?.id))),
      matches:ordered(currentMatches),
      goals:ordered((snapshot.goals||[]).filter(g=>matchIds.has(g.match_id))),
      assignments:ordered((snapshot.match_player_assignments||[]).filter(a=>matchIds.has(a.match_id))),
      levels:ordered((snapshot.tournament_group_levels||[]).filter(l=>String(l.tournament_id)===String(regTour?.id)))
      });
    };
    publicSnapshotSignature=publicSnapshotFingerprint(P);
    function refreshPublicRegistration(background=false){
      if(background && (publicFormInUse() || !navigator.onLine || Date.now()-publicLastRefreshAt<120000))return;
      if(currentRefresh){
        if(!background)refreshAfterWrite=true;
        return currentRefresh;
      }
      currentRefresh=(async()=>{
        do{
          refreshAfterWrite=false;
          await readRegistration(background);
          background=false;
        }while(refreshAfterWrite);
      })().finally(()=>{currentRefresh=null});
      return currentRefresh;
    }
    async function readRegistration(background){
      publicLastRefreshAt=Date.now();
      try{
        // Occasionally reconcile derived ratings and other historical dependencies.
        const canReuseSnapshot=(background || window.__swePublicTeamEditing) && Date.now()-lastFullRegistrationReadAt<30*60*1000;
        const {data:response,error}=await sb.rpc('get_public_registration_update_v1',{
          p_token:token,p_tournament_id:regTour.id,p_revision:canReuseSnapshot?registrationRevision:null
        });
        if(error||publicBootState!==bootState||background&&publicFormInUse())return;
        if(!response){
          clearInterval(window.__swePublicRegistrationInterval);
          document.removeEventListener('visibilitychange',window.__swePublicRegistrationVisibilityHandler);
          $('#publicView').textContent='Ce lien public n’est plus disponible.';
          return;
        }
        const data=response.snapshot;
        if(!data){if(Date.now()-lastRosterRefresh42>=300000)refresh42();await refreshPendingCoolerStatus();updateTournamentCountdowns();return;}
        const nextSignature=publicSnapshotFingerprint(data);
        if(regTour.format!=='league')renderRegistrationHistory(data.tournaments||tournaments,data.seasons||seasons);
        registrationRevision=response.revision;
        lastFullRegistrationReadAt=Date.now();
        // Le contrôle périodique ne doit pas refaire bouger toute la page si
        // personne n'a modifié les inscriptions ou l'organisation.
        if(nextSignature===publicSnapshotSignature){
          if(Date.now()-lastRosterRefresh42>=300000)refresh42();
          await refreshPendingCoolerStatus();updateTournamentCountdowns();
          return;
        }
        publicSnapshotSignature=nextSignature;
        publishPublicAttendance(token,data);
        previousMvp120=data.previous_mvp;
        players=data.players||players;
        seasons=data.seasons||seasons;
        const freshTour=(data.tournaments||[]).find(t=>t.id===regTour.id);
        if(freshTour)regTour=freshTour;
        tournaments=data.tournaments||tournaments;matches=excludeUnplayedFixtures(data.matches||matches,tournaments);goals=data.goals||goals;
        loadPresentationMetadata().catch(()=>{});
        registrations=data.tournament_players||registrations;
        tournamentGroupLevels=data.tournament_group_levels||tournamentGroupLevels;
        renderPublicQuickStats();
        teams=data.teams||teams;
        teamPlayers=data.team_players||teamPlayers;
        teamInvitations=data.team_player_invitations||teamInvitations;
        matchAssignments=data.match_player_assignments||matchAssignments;
        publishPublicCompositionContext();
        renderPublicRegistrationList();refresh42();
        refreshPublicPlayerSelect();
        document.dispatchEvent(new Event('swe:public-roster-updated'));
        updateSelectedRegistrationStatus();
        renderTeamInvitationDecision();
        renderPublicPaymentBox({backgroundRefresh:true});
        loadPublicThirdHalfRegistration();
        loadPublicThirdHalfPreference();
        if(!window.__swePublicTeamEditing)renderPublicTeamBuilder();
        refreshSeasonRankings();
        registrationPresentation?.update();
        if(window.__swePublicTeamEditing)refreshTeamRoster?.();
        updateTournamentCountdowns();
      }catch(error){console.warn('Actualisation des inscriptions',error)}
    }

    bootState.refresh=refreshPublicRegistration;

    async function payRegisteredPlayerOnline(button, feedback, pid, fee) {
      if (button.disabled) return;
      button.disabled = true;
      const amount = Number(button.dataset.amount || fee);
      if(!revolutChoices(regTour).includes(amount-fee)){button.disabled=false;feedback.textContent='Les options ont changé. Actualise la page avant de payer.';return;}
      feedback.textContent = 'Enregistrement de ton inscription…';
      try {
        if(bootState.teamPayer===pid){
          const {error}=await sb.rpc('public_set_tournament_payment_preference',{
            p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_preference:'online',p_cooler_cents:amount-fee
          });
          if(error)throw error;
        }else{
          const {data, error} = await registerWithCooler('public_finalize_swe_registration', {
            p_token: token, p_tournament_id: regTour.id, p_player_id: pid,
            p_preference: 'online', p_cooler_cents: amount - fee, p_item: null
          });
          if (error) throw error;
          if (data?.is_substitute || data?.status === 'waitlist') {
            feedback.textContent = 'Inscription enregistrée sur la liste des remplaçants.';
            await refreshPublicRegistration();
            return;
          }
        }
        feedback.textContent='Paiement en attente de validation par l’organisateur.';
        location.assign(revolutUrl(regTour.admin_payment_link,amount));
      } catch (error) {
        feedback.textContent = error.message || 'Impossible de finaliser ton inscription. Réessaie.';
      } finally {
        button.disabled = false;
      }
    }
    function showRegistrationConfirmation(playerName,data){
      const pos=Number(data?.position||0);
      const isSub=!!data?.is_substitute;
      const subPos=Number(data?.substitute_position||0);
      const nextTeam=Math.ceil(Math.max(11,pos)/5)*5;
      const title=isSub?'🟠 Inscription confirmée — remplaçant':'✅ Inscription confirmée';
      const when=publicRegistrationDateTime(data?.registered_at||new Date().toISOString());
      const detail=isSub
        ? `<b>${esc(playerName)}</b>, tu es le <b>${pos}e inscrit</b> et actuellement <b>remplaçant${subPos?' n°'+subPos:''}</b>.<br>${when?'<span style="font-size:13px;color:#64748b">🕒 Inscrit le '+esc(when)+'</span><br>':''}<br>Pourquoi ? Une nouvelle équipe n’est confirmée que lorsqu’un groupe complet de <b>5 joueurs</b> est atteint. Par exemple, <b>14 inscrits = 2 équipes de 5 + 4 remplaçants</b>. À <b>15 inscrits</b>, ces 5 joueurs deviennent la <b>3e équipe complète</b>.<br><br>Dès que nous atteignons <b>${nextTeam} inscrits</b>, ton statut sera automatiquement mis à jour.`
        : `<b>${esc(playerName)}</b>, ton inscription est bien enregistrée.<br>${when?'<span style="font-size:13px;color:#64748b">🕒 Inscrit le '+esc(when)+'</span><br>':''}<br>Tu es actuellement le <b>${pos}e inscrit</b>.`;
      const old=document.getElementById('registrationConfirmOverlay');if(old)old.remove();
      const ov=document.createElement('div');ov.id='registrationConfirmOverlay';ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
      ov.innerHTML=`<div style="width:min(92vw,440px);background:#fff;border-radius:18px;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.28);text-align:center"><div style="font-size:21px;font-weight:900;margin-bottom:12px">${title}</div><div style="font-size:16px;line-height:1.55;color:#334155">${detail}</div><button id="registrationConfirmOk" class="primary" style="margin-top:20px;min-width:150px">OK</button></div>`;
      document.body.appendChild(ov);
      const close=()=>ov.remove();
      const directRevolut=regTour.admin_payment_link_enabled && regTour.admin_payment_provider==='Revolut' && /^https:\/\/revolut\.me\/[a-zA-Z0-9_-]+\/?$/.test(regTour.admin_payment_link||'');
      if(directRevolut && !isSub){
        const pid=$('#publicPlayerSelect')?.value,fee=Number(regTour.entry_fee_cents||0),panel=document.createElement('div');
        ov.firstElementChild.style.maxHeight='90vh';ov.firstElementChild.style.overflowY='auto';
        panel.style.cssText='text-align:left;margin-top:16px;border-top:1px solid #ddd;padding-top:12px';
        panel.innerHTML='<b>'+ (coolerPaymentActive(regTour)?'🧊 Choisis ta participation à la glacière':'⚽ Règle ta participation au tournoi')+'</b><p style="font-size:13px">'+(coolerPaymentActive(regTour)?(coolerPaymentRequired(regTour)?'Obligatoire par joueur':'Facultative'):'Prix fixé par l’administrateur')+'</p><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">'+revolutChoices(regTour).map((n,i)=>(i===1?'<h4 style="grid-column:1/-1;margin:8px 0 0">🧊 Tournoi + contribution à la glacière</h4>':'')+'<button type="button" data-extra="'+n+'" aria-pressed="'+(i===0)+'" style="'+(i===0?'grid-column:1/-1;':'')+'min-height:84px;border:2px solid '+(i===0?'#16734e':'#cbd5e1')+';border-radius:12px;background:'+['#e7f6ee','#e3f2ff','#fff0d6','#eee5ff'][i?1+(i-1)%3:0]+';color:'+['#16634b','#185a99','#985a0a','#6741a5'][i?1+(i-1)%3:0]+';padding:10px;text-align:center"><strong style="display:block;font-size:1.3rem">'+publicMoney(fee+n)+'</strong><span style="font-size:.8rem">'+(n?'Ta place + '+publicMoney(n)+' de participation à la glacière':'⚽ Tournoi uniquement')+'</span></button>').join('')+'</div><button type="button" id="confirmRevolut" style="display:block;width:100%;margin-top:12px;padding:14px;background:#126b4c;color:white;border-radius:12px;text-align:center;text-decoration:none;font-weight:bold">Payer en ligne</button><button type="button" id="confirmOnsite" style="display:flex;justify-content:center;align-items:center;text-align:center;width:100%;margin-top:8px;padding:12px">🏟️ Payer sur place</button><p id="confirmPayFeedback" style="font-size:12px;color:#475569">Paiement à confirmer par l’organisateur.</p>';
        const ok=ov.querySelector('#registrationConfirmOk');ok.before(panel);ok.textContent='Fermer — payer plus tard';
        panel.querySelectorAll('[data-extra]').forEach(btn=>btn.onclick=()=>{const total=fee+Number(btn.dataset.extra);panel.querySelectorAll('[data-extra]').forEach(x=>{x.setAttribute('aria-pressed',String(x===btn));x.style.borderColor=x===btn?'#16734e':'#cbd5e1';x.style.boxShadow=x===btn?'0 0 0 2px #16734e':'none';});const link=panel.querySelector('#confirmRevolut');link.dataset.amount=String(total);});
        panel.querySelector('[data-extra]')?.click();
        panel.querySelector('#confirmRevolut').onclick=e=>payRegisteredPlayerOnline(e.currentTarget,panel.querySelector('#confirmPayFeedback'),pid,fee);
        panel.querySelector('#confirmOnsite').onclick=async()=>{if(!revolutChoices(regTour).includes(Number(panel.querySelector('#confirmRevolut').dataset.amount||fee)-fee)){panel.querySelector('#confirmPayFeedback').textContent='Les options ont changé. Actualise la page.';return;}const {error}=await sb.rpc('public_set_tournament_payment_preference',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_preference:'onsite',p_cooler_cents:Number(panel.querySelector('#confirmRevolut').dataset.amount||fee)-fee});panel.querySelector('#confirmPayFeedback').textContent=error?error.message:'Paiement sur place enregistré.';if(!error)close();};
      }
      ov.querySelector('#registrationConfirmOk').onclick=close;
      ov.onclick=e=>{if(e.target===ov)close()};
    }


    // Public links only receive linked-account status and a two-digit phone hint; the full number stays server-side.
    async function recordRegistrationContact(pid,details){
      if(testing)return;
      const {error}=await sb.rpc('declare_tournament_registration_contact_v1',{
        p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_email:details.email,p_phone:details.phone,p_phone_confirmed:true
      });
      if(error)throw error;
    }
    async function askRegistrationContact(name,pid=null,initial=null){
      if(testing)return {email:'',phone:''};
      let hint=null;
      if(pid){
        try{
          const {data,error}=await sb.rpc('get_public_registration_contact_hint_v2',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid});
          if(error||!data)throw error||new Error('Inscription indisponible.');
          hint=data;
          if(hint.account_linked===true){const contactBtn=$('#publicUpdateRegistrationContact150');if(contactBtn)contactBtn.hidden=true;return {linked:true};}
        }catch(error){$('#publicRegStatus').textContent=error?.message||'Impossible de vérifier le profil. Réessaie.';return null;}
      }
      const phoneSuffix=/^[0-9]{2}$/.test(String(hint?.phone_last2||''))?String(hint.phone_last2):null;
      return new Promise(resolve=>{
        const d=document.createElement('dialog');d.id='sweRegistrationContact149';d.style.cssText='width:min(94vw,460px);max-height:90dvh;overflow:auto;border:1px solid #d5e5dc;border-radius:20px;padding:20px;color:#18362d;background:#fff;box-shadow:0 20px 60px #1235';
        d.innerHTML='<style>#sweRegistrationContact149::backdrop{background:#102e27a8}#sweRegistrationContact149 form{display:grid;gap:12px}#sweRegistrationContact149 label{display:grid;gap:5px;font-weight:650}#sweRegistrationContact149 input:not([type=checkbox]){width:100%;min-width:0}#sweRegistrationContact149 .swe-own-phone{display:flex;align-items:flex-start;gap:9px;font-weight:500}#sweRegistrationContact149 button{min-height:44px}</style><form><h2 style="margin:0">Tes coordonnées</h2><p style="margin:0" id="sweRegContactName149"></p><label>Ton adresse email<input name="email" type="email" autocomplete="email" maxlength="254" required placeholder="prenom@email.fr"></label><div id="sweStoredPhoneChoice149" hidden><p id="sweStoredPhoneLabel149" style="font-weight:750;margin:0 0 8px"></p><label class="swe-own-phone"><input type="radio" name="phoneChoice" value="stored" style="width:auto;margin-top:3px">Oui, c’est bien mon numéro</label><label class="swe-own-phone"><input type="radio" name="phoneChoice" value="new" style="width:auto;margin-top:3px">Non, je veux indiquer mon numéro actuel</label></div><label id="sweRegPhoneInput149">Ton numéro de téléphone actuel<input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="32" required placeholder="0696…"></label><label class="swe-own-phone"><input name="owner" type="checkbox" required style="width:auto;margin-top:3px">Je confirme que ce numéro de téléphone est bien le mien.</label><p class="muted" style="margin:0;font-size:.85rem">Ces coordonnées restent privées et sont communiquées à l’organisateur. Si ton numéro a changé, indique le nouveau. Elles ne suffisent pas à rattacher ton profil.</p><div style="background:#edf7f0;border:1px solid #cfe4d6;border-radius:12px;padding:12px"><b>Retrouve tes performances avec ton compte SWÉ gratuit</b><p style="margin:5px 0 0;font-size:.88rem">Après ton inscription, crée ton compte avec cette adresse email et rattache ton profil historique pour consulter le classement de la saison, tes buts, passes et distinctions.</p></div><p role="status" style="margin:0;color:#9c2536;font-size:.88rem"></p><button class="primary" type="submit">Confirmer et continuer</button><button type="button" data-contact-cancel>Annuler</button></form>';
        d.querySelector('#sweRegContactName149').textContent=name+' : vérifie tes informations avant de confirmer ta participation.';
        const form=d.querySelector('form'),submit=form.querySelector('button[type=submit]'),status=form.querySelector('[role=status]');let value=null,inFlight=false;
        const choice=d.querySelector('#sweStoredPhoneChoice149'),phoneField=d.querySelector('#sweRegPhoneInput149');
        const useStored=()=>!!phoneSuffix&&form.elements.phoneChoice.value==='stored';
        function syncPhoneChoice(){const stored=useStored();phoneField.hidden=stored;phoneField.style.display=stored?'none':'';form.elements.phone.required=!stored;form.elements.phone.disabled=stored;}
        if(phoneSuffix){choice.hidden=false;d.querySelector('#sweStoredPhoneLabel149').textContent='Numéro enregistré : •••••••• '+phoneSuffix;form.querySelector('[name=phoneChoice][value=stored]').checked=true;form.querySelectorAll('[name=phoneChoice]').forEach(r=>r.onchange=()=>{form.elements.owner.checked=false;syncPhoneChoice();});}
        if(initial){form.elements.email.value=initial.email||'';if(initial.phone&&!String(initial.phone).startsWith('stored:')){form.elements.phone.value=initial.phone;if(phoneSuffix)form.querySelector('[name=phoneChoice][value=new]').checked=true;}form.elements.owner.checked=true;}
        syncPhoneChoice();
        form.onsubmit=async e=>{
          e.preventDefault();if(inFlight||!form.reportValidity())return;
          const stored=useStored(),phone=stored?'stored:'+phoneSuffix:form.elements.phone.value.trim(),email=form.elements.email.value.trim().toLowerCase(),digits=phone.replace(/[^0-9]/g,'');
          if(!stored&&(!/^[+0-9(). -]+$/.test(phone)||digits.length<8||digits.length>15)){status.textContent='Indique un numéro de téléphone valide.';form.elements.phone.focus();return;}
          if(!form.elements.owner.checked){status.textContent='Confirme que ce numéro est bien le tien.';return;}
          inFlight=true;submit.disabled=true;form.querySelector('[data-contact-cancel]').disabled=true;status.textContent='Enregistrement…';
          try{const details={email,phone};if(pid)await recordRegistrationContact(pid,details);value=details;d.close();}
          catch(error){status.textContent=error?.message||'Impossible d’enregistrer les coordonnées. Réessaie.';inFlight=false;submit.disabled=false;form.querySelector('[data-contact-cancel]').disabled=false;}
        };
        form.querySelector('[data-contact-cancel]').onclick=()=>d.close();
        d.addEventListener('cancel',e=>{if(inFlight)e.preventDefault()});
        d.addEventListener('close',()=>{d.remove();resolve(value)},{once:true});
        document.body.append(d);d.showModal();
      });
    }

    const contactUpdate=$('#publicUpdateRegistrationContact150');if(contactUpdate)contactUpdate.onclick=async()=>{const pid=$('#publicPlayerSelect').value;if(!pid)return;contactUpdate.disabled=true;try{const player=players.find(p=>String(p.id)===String(pid));const contact=await askRegistrationContact(player?.name||'Joueur',pid);if(contact)toast(contact.linked?'Ton compte SWÉ est déjà rattaché.':'Coordonnées enregistrées, inscription inchangée ✅');}finally{contactUpdate.disabled=false;}};
    $('#publicJoin').onclick=async()=>{
      if(regTour.format!=='league'&&tournamentDeadlineMs(regTour)!==null&&Date.now()>=tournamentDeadlineMs(regTour))return $('#publicRegStatus').textContent='⛔ Les inscriptions sont terminées.';
      const pid=$('#publicPlayerSelect').value;if(!pid)return $('#publicRegStatus').textContent='Choisis ton nom.';
      const contactName=players.find(p=>String(p.id)===String(pid))?.name||'Joueur';
      const joinButton=$('#publicJoin');if(joinButton.disabled)return;joinButton.disabled=true;
      let contact;try{contact=await askRegistrationContact(contactName,pid);}finally{joinButton.disabled=false;}
      if(!contact)return;
      if($('#publicPlayerSelect').value!==pid)return $('#publicRegStatus').textContent='Le joueur sélectionné a changé. Réessaie.';
      if(!(liveSheet?.openPayment&&liveSheet.canPay())&&regTour.admin_payment_link_enabled && regTour.admin_payment_provider==='Revolut'){
        const old=document.getElementById('sweFinalizeRegistration');if(old)old.remove();
        const fee=Number(regTour.entry_fee_cents||0),coolerActive=coolerPaymentActive(regTour);
        const d=document.createElement('dialog');d.id='sweFinalizeRegistration';d.style.cssText='width:min(94vw,480px);max-height:92dvh;overflow:auto;border:1px solid #dce5e1;border-radius:22px;padding:0;color:#16332d;background:#fff;box-shadow:0 24px 80px #102b3855;font-family:system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;font-size:14px;line-height:1.5';
        d.innerHTML='<style>#sweFinalizeRegistration::backdrop{background:#102b38aa;backdrop-filter:blur(3px)}#sweFinalizeRegistration *{box-sizing:border-box;font-family:inherit}#sweFinalizeRegistration button{display:flex;align-items:center;justify-content:center;text-align:center;width:100%;min-height:48px;border-radius:12px;font-size:14px;font-weight:650;letter-spacing:0;padding:12px;box-shadow:none}#sweFinalizeRegistration select{display:block;width:100%;margin-top:7px;min-height:48px;border:1px solid #cbd9d5;border-radius:10px;background:#fff;color:#202936;font-size:16px;font-weight:700;text-align:center;text-align-last:center;padding:10px 12px}#sweFinalizeRegistration label{display:block;text-align:center;font-weight:750;font-size:16px;color:#24559a}#sweFinalizeRegistration header{text-align:center}#sweFinalizeRegistration button:focus-visible,#sweFinalizeRegistration select:focus-visible{outline:3px solid #e8b94e;outline-offset:2px}</style><header style="background:#123d34;color:white;padding:22px 24px"><small style="font-size:11px;letter-spacing:1.5px;font-weight:650;color:#a6e2c8">SWÉ TOURNAMENT · SAISON 2</small><h2 style="font-size:24px;line-height:1.2;font-weight:700;letter-spacing:-.5px;color:white;margin:8px 0;width:100%;display:block;text-align:center;align-self:stretch">Finalise ton inscription</h2><p style="font-size:13px;color:#d4e9e1;margin:0">Choisis ta participation et ton mode de paiement.</p></header><div style="padding:22px 24px"><label'+(coolerActive?'':' hidden style="display:none"')+'>Participation financière<select id="sweFinalExtra">'+revolutChoices(regTour).map(n=>'<option value="'+n+'">'+(n?'Ta place + '+publicMoney(n)+' de participation à la glacière':'Tournoi seul')+' — '+publicMoney(fee+n)+'</option>').join('')+'</select></label><label style="margin-top:18px;'+(coolerActive?'':'display:none')+'">Un apport pour la 3e mitan ? <span style="font-weight:600;color:#64748b">(facultatif)</span><select id="sweFinalItem"><option value="">Non / pas cette fois</option><option value="beers_3">3 bières</option><option value="beers_6">6 bières</option><option value="beers_12">12 bières</option><option value="soft_drinks">Boissons sans alcool</option><option value="ice">Glaçons</option><option value="snacks">À grignoter</option><option value="other">Autre apport</option></select></label><div style="display:flex;align-items:center;justify-content:space-between;background:#edf6f1;border-radius:12px;padding:14px;margin:18px 0"><span style="font-weight:600">Total à régler</span><strong id="sweFinalTotal" style="font-size:25px;letter-spacing:-.7px;color:#126447">'+publicMoney(fee+(revolutChoices(regTour)[0]??0))+'</strong></div><div style="display:grid;gap:10px"><button type="button" data-mode="online" style="background:#126b4c;color:white;border:1px solid #126b4c">Payer en ligne</button><div style="display:flex;justify-content:center;align-items:center;gap:8px;margin:0 0 4px"><span style="display:inline-flex;align-items:center;justify-content:center;background:#17428a;color:white;font-weight:800;border-radius:5px;width:44px;height:26px">CB</span><span style="display:inline-flex;align-items:center;justify-content:center;background:#101010;color:white;font-weight:700;border-radius:5px;width:70px;height:26px">Revolut</span><img src="https://upload.wikimedia.org/wikipedia/commons/b/b0/Apple_Pay_logo.svg" alt="Apple Pay" style="width:54px;height:26px;object-fit:contain"></div><button type="button" data-mode="onsite" style="background:#e8f1ff;color:#184d89;border:1px solid #bdd4f5">🏟️ Payer sur place</button><button type="button" data-cancel style="background:#fff;color:#9b3440;border:1px solid #e8c9cd">Annuler</button></div><p role="status" style="margin:8px 0 0;color:#a12e38"></p></div>';
        d.querySelector('#sweFinalExtra').onchange=e=>{d.querySelector('#sweFinalTotal').textContent=publicMoney(fee+Number(e.target.value));};
        document.body.append(d);d.showModal();d.querySelector('[data-cancel]').onclick=()=>d.close();d.addEventListener('close',()=>d.remove(),{once:true});
        d.querySelectorAll('[data-mode]').forEach(btn=>btn.onclick=async()=>{const mode=btn.dataset.mode,extra=coolerPaymentActive(regTour)?Number(d.querySelector('#sweFinalExtra').value):0,item=coolerPaymentActive(regTour)?d.querySelector('#sweFinalItem').value||null:null;if(!revolutChoices(regTour).includes(extra)){d.querySelector('[role="status"]').textContent='Les options ont changé. Ferme puis rouvre le paiement.';return;}d.querySelectorAll('button').forEach(x=>x.disabled=true);const {data,error}=await registerWithCooler('public_finalize_swe_registration',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_preference:mode,p_cooler_cents:extra,p_item:item});if(error){d.querySelector('[role="status"]').textContent=error.message;d.querySelectorAll('button').forEach(x=>x.disabled=false);return;}d.close();$('#publicRegStatus').textContent=data?.is_substitute?'🟠 Inscription enregistrée — remplaçant.':'🟢 Inscription confirmée !';await refreshPublicRegistration();if(mode==='online'&&!data?.is_substitute)location.href=revolutUrl(regTour.admin_payment_link,fee+extra);});
        return;
      }
      const b=$('#publicJoin');b.disabled=true;
      const {data,error}=await registerWithCooler('public_tournament_registration',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_action:'join'});
      b.disabled=false;if(error)return $('#publicRegStatus').textContent=error.message;
      const selectedName=($('#publicPlayerSelect').selectedOptions?.[0]?.textContent||'Joueur').replace(/\s+—.*$/,'').trim();
      $('#publicRegStatus').textContent=data?.is_substitute?'🟠 Inscription confirmée : tu es actuellement remplaçant.':'🟢 Inscription confirmée !';
      if(liveSheet?.openPayment&&liveSheet.canPay()&&!data?.is_substitute&&data?.status!=='waitlist'){
        await refreshPublicRegistration();
        if(liveSheet.openPayment(pid))return;
      }
      if(testing&&sb.openPayment&&!data?.is_substitute&&data?.status!=="waitlist"){await refreshPublicRegistration();sb.openPayment(pid);return}
      showRegistrationConfirmation(selectedName,data);
      await refreshPublicRegistration();
    };
    if($('#publicNewPlayerJoin'))$('#publicNewPlayerJoin').onclick=async()=>{
      const name=$('#publicNewPlayerName').value.trim();
      if(!name)return $('#publicRegStatus').textContent='Entre ton nom pour t’inscrire.';
      const declared=await askRegistrationContact(name);if(!declared)return;
      const b=$('#publicNewPlayerJoin');b.disabled=true;
      const {data,error}=await sb.rpc('public_register_new_tournament_player',{p_token:token,p_tournament_id:regTour.id,p_name:name});
      b.disabled=false;
      if(error)return $('#publicRegStatus').textContent=error.message;
      $('#publicNewPlayerName').value='';
      if(data?.player_id){try{await recordRegistrationContact(data.player_id,declared);}catch(error){await askRegistrationContact(name,data.player_id,declared);}}
      $('#publicRegStatus').textContent=data?.status==='waitlist'
        ? '🟠 Quota atteint : tu es inscrit comme remplaçant. 🆕 1ère fois'
        : '🟢 Inscription confirmée ! 🆕 1ère fois';
      await refreshPublicRegistration();
    };
    $('#publicLeave').onclick=async()=>{
      const pid=$('#publicPlayerSelect').value;if(!pid)return $('#publicRegStatus').textContent='Choisis ton nom.';
      const b=$('#publicLeave');b.disabled=true;
      const {error}=await sb.rpc('public_tournament_registration',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_action:'absent'});
      b.disabled=false;if(error)return $('#publicRegStatus').textContent=error.message;
      $('#publicRegStatus').textContent='Inscription retirée.';
      await refreshPublicRegistration();
    };
    const guestFeedback=message=>{let feedback=$('#publicGuestFeedback');if(!feedback){feedback=document.createElement('p');feedback.id='publicGuestFeedback';feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');feedback.style.cssText='padding:10px;border:1px solid #9cb5cb;border-radius:10px;background:#eef6ff;color:#173b67;font-weight:700';$('#publicAddGuest').after(feedback);}feedback.textContent=message;const status=$('#publicRegStatus');if(status)status.textContent=message;};
    addGuestLevelField($('#publicGuestName'));
    $('#publicAddGuest').type='button';
    $('#publicAddGuest').onclick=async event=>{
      event?.preventDefault();
      if(regTour.format!=='league'&&tournamentDeadlineMs(regTour)!==null&&Date.now()>=tournamentDeadlineMs(regTour))return guestFeedback('⛔ Les inscriptions sont terminées.');
      const host=$('#publicPlayerSelect').value;
      const existingId=$('#publicPreviousGuest').value;
      const guestName=existingId?$('#publicPreviousGuest').selectedOptions[0].dataset.name:$('#publicGuestName').value.trim();
      if(!host)return guestFeedback('Choisis d’abord ton nom dans la liste ci-dessus. Tu peux ajouter un invité même si tu es déjà inscrit.');
      if(guestBlocked(host)&&!existingId)return guestFeedback('Sélectionne un invité déjà enregistré ou contacte l’administrateur.');
      if(!guestName)return guestFeedback('Entre le nom de ton invité.');
      const existingGuest=players.find(p=>p.id===$('#publicPreviousGuest')?.value);
      if(existingGuest&&registrations.some(r=>r.tournament_id===regTour.id&&r.player_id===existingGuest.id&&r.present))return guestFeedback('Cet invité est déjà inscrit à cette édition.');
      const levelSelect=$('#publicGuestName').nextElementSibling.querySelector('select');
      if(!levelSelect.value){levelSelect.focus();return guestFeedback('Indique le niveau de ton invité pour équilibrer les équipes.');}
      const usageBefore=publicGuestUsage(host);
      if(usageBefore.remaining<=0)return guestFeedback('Tu as déjà utilisé tes 5 invitations pour ce tournoi.');
      const phone=$('#publicGuestPhone').value.trim();
      const addMember=$('#publicGuestMember').checked;
      if(addMember&&!phone)return guestFeedback('Pour ajouter ton invité comme membre du groupe, indique son numéro de mobile.');
      const b=$('#publicAddGuest'),originalLabel=b.textContent;b.disabled=true;b.textContent='Enregistrement…';guestFeedback('Enregistrement de ton invité…');try{
      const {data,error}=await sb.rpc(existingId?'register_existing_guest_with_level':'register_guest_with_level',{...(existingId?{p_existing:existingId}:{}),p_level:Number(levelSelect.value),p_token:token,p_tournament_id:regTour.id,p_host_player_id:host,p_guest_name:guestName,p_phone_number:phone||null,p_add_as_member:addMember});
      b.disabled=false;if(error)return guestFeedback(error.message);
      levelSelect.value='';$('#publicGuestName').value='';$('#publicPreviousGuest').value='';$('#publicGuestPhone').value='';$('#publicGuestMember').checked=false;
      const used=publicGuestUsage(host).used+1;
      const remaining=Math.max(0,PUBLIC_GUEST_LIMIT-used);
      const hostIsRegistered=registrations.some(r=>r.tournament_id===regTour.id&&r.player_id===host&&r.present);
      guestFeedback((data?.status==='waitlist'?'🟠 Quota atteint : l’invité est inscrit comme remplaçant.':'🟢 Invité ajouté et confirmé !')+(data?.member?' Il est aussi enregistré comme membre du groupe.':'')+(!hostIsRegistered&&regTour.format!=='league'?' Tu restes non inscrit au tournoi.':'')+' • '+remaining+' invitation'+(remaining>1?'s':'')+' restante'+(remaining>1?'s':'')+'.');
      await refreshPublicRegistration();
      document.dispatchEvent(new Event('swe:guest-added'));
      return true;
      }catch(error){guestFeedback(error?.message||'Connexion interrompue. Réessaie d’ajouter ton invité.');}finally{b.disabled=false;b.textContent=originalLabel;syncGuestNameField();}
    };
    if(window.__swePublicRegistrationInterval)clearInterval(window.__swePublicRegistrationInterval);
    // Full-workspace snapshots are expensive. Refresh periodically only while visible;
    // mutations still call refreshPublicRegistration() immediately.
    if(!testing)window.__swePublicRegistrationInterval=window.setInterval(()=>{
      refreshPublicRegistration(true);
    },120000);
    if(window.__swePublicRegistrationVisibilityHandler){
      document.removeEventListener('visibilitychange',window.__swePublicRegistrationVisibilityHandler);
    }
    window.__swePublicRegistrationVisibilityHandler=()=>{
      refreshPublicRegistration(true);
    };
    document.addEventListener('visibilitychange',window.__swePublicRegistrationVisibilityHandler);
  }else{
    regBox.innerHTML=consultationOnly
      ? '<div class="readonly-note"><b>👁️ Consultation uniquement</b><div class="muted" style="margin-top:5px">Ce lien affiche les résultats, classements et informations publiques du groupe. Pour s’inscrire à un Swé, utilise le lien d’inscription propre au tournoi.</div></div>'
      : '<p class="muted">Aucune inscription ouverte actuellement.</p>';
  }

  const entryChoiceCard=$('#publicEntryChoiceCard');
  const soloCard=$('#publicRegistrationCard');
  const teamCard=$('#publicTeamBuilderCard');
  if(consultationOnly){
    entryChoiceCard?.classList.add('hidden');
    soloCard?.classList.add('hidden');
    teamCard?.classList.add('hidden');
    // The generic public link must never show dead registration buttons.
    if(entryChoiceCard)entryChoiceCard.style.setProperty('display','none','important');
    if(openTours.length){
      const links=document.createElement('section');links.className='card';links.id='swePublicSelectOpenTournament';
      const heading=document.createElement('h2');heading.className='sectiontitle';heading.textContent='⚽ Choisir le SWÉ auquel s’inscrire';links.append(heading);
      const description=document.createElement('p');description.textContent='Plusieurs SWÉs sont ouverts. Sélectionne celui auquel tu souhaites participer.';links.append(description);
      for(const tour of openTours){
        const go=document.createElement('a');go.className='primary';go.style.cssText='display:block;padding:14px;margin:10px 0;border-radius:12px;text-decoration:none';
        const u=new URL(location.href);u.searchParams.set('tournament',tour.id);u.searchParams.set('view',tour.format==='league'?'league-session':'tournament');
        go.href=u.toString();go.textContent=(tour.name||'SWÉ')+' · '+(tour.tournament_date||'')+(tour.start_time?' · '+String(tour.start_time).slice(0,5):'')+' →';
        links.append(go);
      }
      entryChoiceCard?.before(links);
    }
  }
  function setPublicEntryMode(mode,scrollTarget){
    if(!entryChoiceCard||!soloCard||!teamCard)return;
    const premium=$('#publicView').classList.contains('swe-premium');
    if(premium&&!mode)mode='solo';
    if(mode!=='team'){window.__swePublicTeamEditing=false;bootState.resetCaptainPayment?.();}
    entryChoiceCard.classList.toggle('hidden',!!mode&&!premium);
    $('#chooseSoloMode')?.setAttribute('aria-pressed',String(mode==='solo'));
    $('#chooseTeamMode')?.setAttribute('aria-pressed',String(mode==='team'));
    soloCard.classList.toggle('hidden',mode!=='solo');
    teamCard.classList.toggle('hidden',mode!=='team');
    if(mode){
      const behavior=matchMedia('(pointer:coarse)').matches?'auto':'smooth';
      if(scrollTarget)scrollTarget.scrollIntoView({block:'start',behavior});
      else window.scrollTo({top:0,behavior});
    }
  }
  if(regTour){
    $('#chooseTeamMode').classList.remove('hidden');
    if(regTour.format==='league'){
      const title=entryChoiceCard?.querySelector('.sectiontitle');if(title)title.textContent='🏁 Inscription au Swé de Ligue';
      const help=entryChoiceCard?.querySelector('.muted');if(help)help.innerHTML='Cette page concerne uniquement ce <b>Swé de Ligue</b>. Elle permet de confirmer ta participation à cette journée ou de venir avec ton équipe. L’inscription à la Ligue elle-même utilise un autre lien.';
    }
    const teamBtn=$('#chooseTeamMode');
    if(teamBtn){
      const teamTitle=teamBtn.querySelector('div[style*="font-size:1.2rem"]');
      if(teamTitle)teamTitle.textContent='Je viens avec mon équipe';
      const teamHelp=teamBtn.querySelectorAll('div');
      if(teamHelp.length) teamBtn.title='Équipe de 5 joueurs maximum, avec jusqu’à 4 coéquipiers ou invités';
    }
    $('#chooseSoloMode').onclick=()=>setPublicEntryMode('solo');
    $('#chooseTeamMode').onclick=()=>{
      // A repeated tap on the active tab must not discard the verified captain or draft.
      if(!teamCard.classList.contains('hidden')){setPublicEntryMode('team',teamCard);return;}
      // Nouvelle ouverture volontaire : repartir d'un formulaire propre.
      bootState.resetCaptainPayment?.();
      window.__swePublicTeamEditing=false;
      renderPublicTeamBuilder();
      setPublicEntryMode('team');
    };
    $('#backFromSoloMode').onclick=()=>setPublicEntryMode(null);
    $('#backFromTeamMode').onclick=()=>{
      window.__swePublicTeamEditing=false;
      setPublicEntryMode(null);
    };
    const returningToRegistration=location.hash==='#publicPlayerSelect';
    setPublicEntryMode(returningToRegistration?'solo':null);
    if(returningToRegistration)$('#publicPlayerSelect')?.scrollIntoView({block:'center'});
  }else if(entryChoiceCard){
    entryChoiceCard.classList.add('hidden');
  }

  if(regTour?.format==='league'){
    // Un lien de Swé de Ligue ne doit jamais afficher les anciens classements de tournoi/saison.
    ['publicTeamRanking','publicSeasonScorers','publicSeasonAssists','publicSeasonWins','publicLastTournamentDetails','publicHistory'].forEach(id=>{
      const el=$('#'+id);const card=el?.closest('.card');if(card)card.classList.add('hidden');
    });
  }

  let refreshTeamRoster;
  const teamBuilder=$('#publicTeamBuilder');
  const teamBuilderCard=$('#publicTeamBuilderCard');
  function renderPublicTeamBuilder(){
    if(!teamBuilder||!teamBuilderCard)return;
    if(!regTour){
      teamBuilderCard.classList.add('hidden');return;
    }
    const creators=players.filter(pl=>pl.active&&pl.is_group_member!==false).sort((a,b)=>a.name.localeCompare(b.name));
    teamBuilder.innerHTML=
      '<div class="player" style="background:linear-gradient(145deg,#eef5ff,#f8fbff);border:1px solid #d7e7fb"><div style="font-size:1.05rem;font-weight:800">🔐 Étape 1 — Code équipe</div><div class="muted" style="margin-top:5px;line-height:1.6"><b>Tu viens avec ton équipe ?</b> Demande à <b>Forssa</b> de te communiquer ton <b>code équipe</b> pour pouvoir inscrire ton équipe au tournoi !</div><div class="space"></div><input id="publicTeamCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="Code équipe personnel (6 chiffres)"><div class="space"></div><button id="publicValidateTeamCode" type="button" class="primary" style="width:100%">Valider le code</button><div id="publicTeamCodeStatus" class="muted" style="margin-top:8px"></div></div>'+
      '<div id="publicTeamFormAfterCode" class="hidden"><section id="publicTeamCurrentRoster" class="swe-team-manager" hidden></section><p id="publicTeamRosterFeedback" role="status" aria-live="polite"></p><button type="button" id="publicPayCaptain" class="primary" hidden>Payer ma place</button><div id="publicCaptainPaymentBox" class="hidden" aria-live="polite"></div>'+
      '<div class="player" style="margin-top:12px;background:#fbfcfd"><div style="font-size:1.05rem;font-weight:800">🙋🏽‍♂️ Étape 2 — Identifie-toi</div><div class="muted" style="margin-top:5px">Choisis ton nom parmi les membres actifs du groupe.</div><div class="space"></div><select id="publicTeamCreator"><option value="">Choisis ton nom</option>'+creators.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join('')+'</select></div>'+
      '<div class="player" style="margin-top:12px;background:#fbfcfd"><div style="font-size:1.05rem;font-weight:800">🛡️ Étape 3 — Identité de l’équipe</div><div class="muted" style="margin-top:5px">Choisis un nom court et indique obligatoirement la couleur des maillots.</div><div class="space"></div><input id="publicTeamName" maxlength="30" placeholder="Ex. Les Lions, Team Nord, FC Poto..."><div class="space"></div><div id="publicTeamColorChoices" class="row" style="gap:8px;flex-wrap:wrap"><button type="button" data-team-color="#111827" style="background:#111827;color:white">Noir</button><button type="button" data-team-color="#2563eb" style="background:#2563eb;color:white">Bleu</button><button type="button" data-team-color="#f8fafc" style="background:#f8fafc;color:#111827;border:1px solid #cbd5e1">Blanc</button><button type="button" data-team-color="#dc2626" style="background:#dc2626;color:white">Rouge</button><button type="button" data-team-color="#16a34a" style="background:#16a34a;color:white">Vert</button><button type="button" data-team-color="#eab308" style="background:#eab308;color:#111827">Jaune</button><button type="button" data-team-color="#f97316" style="background:#f97316;color:white">Orange</button><button type="button" data-team-color="#7c3aed" style="background:#7c3aed;color:white">Violet</button><button type="button" data-team-color="#ec4899" style="background:#ec4899;color:white">Rose</button><button type="button" data-team-color="#78350f" style="background:#78350f;color:white">Marron</button><button type="button" data-team-color="#64748b" style="background:#64748b;color:white">Gris</button></div><div id="publicTeamColorStatus" class="muted" style="margin-top:6px">Aucune couleur sélectionnée.</div></div>'+
      '<div id="publicTeamAdditions" class="player" style="margin-top:12px"><div style="font-size:1.05rem;font-weight:800">👥 Ajouter des coéquipiers</div><div class="muted" style="margin-top:5px">Ton équipe peut être créée avec <b>1 à 5 joueurs</b>. Lors de la génération, le noyau formé par le créateur, les membres ayant accepté et ses Guests est conservé. Tu n’es donc pas obligé de la compléter tout de suite : lors de la génération finale, les places encore libres seront remplies avec les joueurs inscrits en <b>Équipe aléatoire</b>. Tu peux sélectionner tous les membres actifs du groupe, même non inscrits au tournoi ; ils devront confirmer leur participation à ton équipe. Les invités hors groupe sont ajoutés directement.</div><button id="publicTeamRefreshMates" type="button" style="margin-top:10px">Actualiser les inscrits</button><div id="publicTeamMateBox" style="margin-top:12px"><p class="muted">Sélectionne d’abord ton nom.</p></div><div id="publicTeamSlotsStatus" class="muted" style="margin-top:8px"><b>0/4 coéquipiers ajoutés</b> • 4 places restantes</div><div style="height:1px;background:#e8ecef;margin:14px 0"></div><b>👥 Composition de ton équipe</b><div class="muted" style="margin:4px 0 8px;line-height:1.6">Tu peux compléter les 4 places autour de toi comme tu veux : <b>1 membre + 3 invités</b>, <b>2 membres + 2 invités</b>, <b>3 membres + 1 invité</b> ou <b>4 membres</b>. Le total reste limité à 4 coéquipiers en plus de toi.</div><div class="player" style="background:#fff8e8;border:1px solid #f2d18a;margin:8px 0"><b>ℹ️ Accord des membres</b><div class="muted" style="margin-top:4px;line-height:1.55">Un membre du groupe ajouté ici reçoit une <b>proposition d’équipe</b>. Lorsqu’il sélectionnera son nom sur le lien d’inscription, il pourra <b>accepter</b> ou <b>refuser</b>. S’il refuse, il reste inscrit mais repasse en <b>Équipe aléatoire</b>.</div></div><b>➕ Invités de ton équipe (hors groupe)</b><div id="publicTeamGuests"><input data-team-guest placeholder="Nom de l’invité 1"></div><div class="row" style="margin-top:8px"><button id="publicAddTeamGuest" type="button" class="primary">+ Ajouter un autre invité</button></div></div>'+
      '<div class="space"></div><button id="publicCreateTeam" class="primary" style="width:100%;padding:14px;font-size:1.05rem">🔥 Valider mon équipe</button>'+
      '<div id="publicTeamStatus" class="muted" style="margin-top:8px"></div></div>';

    const creatorSel=$('#publicTeamCreator');
    const mateBox=$('#publicTeamMateBox');
    const codeInput=$('#publicTeamCode');
    const codeStatus=$('#publicTeamCodeStatus');
    const formAfterCode=$('#publicTeamFormAfterCode');
    let validatedTeamCode='';
    let savingTeam=false;
    let changingRoster=false;
    const currentRoster=$('#publicTeamCurrentRoster');
    const rosterFeedback=$('#publicTeamRosterFeedback');
    const ownTeam=()=>teams.find(t=>t.tournament_id===regTour.id&&String(t.created_by_player_id||'')===String(creatorSel.value||'')&&t.is_preformed===true);
    function teamEditorLocked(){
      return regTour.status!=='draft'||regTour.registration_open===false||
        (regTour.format!=='league'&&tournamentDeadlineMs(regTour)!==null&&Date.now()>=tournamentDeadlineMs(regTour))||
        !!regTour.teams_published_at||Number(regTour.generated_team_count||0)>0||
        ['pending','approved'].includes(regTour.team_review_status)||matches.some(m=>m.tournament_id===regTour.id);
    }
    function syncTeamIdentity(){
      const team=ownTeam(),nameInput=$('#publicTeamName');
      if(!team)return;
      if(nameInput){nameInput.value=team.name||'';nameInput.disabled=true;}
      selectedTeamColor=String(team.color||'').toLowerCase();
      document.querySelectorAll('#publicTeamColorChoices [data-team-color]').forEach(b=>{
        const active=b.dataset.teamColor===selectedTeamColor;
        b.disabled=true;b.style.outline=active?'3px solid #0f5132':'none';b.style.outlineOffset=active?'2px':'0';
      });
      const colorLabel=[...document.querySelectorAll('#publicTeamColorChoices [data-team-color]')].find(b=>b.dataset.teamColor===selectedTeamColor)?.textContent;
      const colorStatus=$('#publicTeamColorStatus');if(colorStatus)colorStatus.textContent='👕 Couleur actuelle : '+(colorLabel||'définie');
      captainPayment.hidden=!(Number(regTour.entry_fee_cents)>0);
    }
    currentRoster.onclick=async event=>{
      const button=event.target.closest('[data-remove-teammate]');
      if(!button||changingRoster||savingTeam||!validatedTeamCode||teamEditorLocked())return;
      const team=ownTeam(),pid=button.dataset.removeTeammate;
      if(!team||pid===creatorSel.value)return;
      const pending=button.dataset.pending==='true';
      const name=players.find(p=>String(p.id)===pid)?.name||'ce joueur';
      const question=pending?'Annuler la proposition d’équipe pour '+name+' ?':'Retirer '+name+' de ton équipe ? Son inscription au SWÉ et son paiement éventuel seront conservés.';
      if(!confirm(question))return;
      changingRoster=true;button.disabled=true;rosterFeedback.textContent='Mise à jour de la composition…';updateTeamSlotsStatus();
      const code=validatedTeamCode;
      try{
        const {error}=await sb.rpc('public_remove_preformed_teammate_v112',{p_token:token,p_tournament_id:regTour.id,p_code:code,p_team_id:team.id,p_player_id:pid});
        if(error)throw error;
        await bootState.refresh?.();
        if(currentRoster.isConnected&&validatedTeamCode===code){renderMates(true);rosterFeedback.textContent=pending?'Proposition annulée.':'Joueur retiré de ton équipe. Son inscription est conservée.';}
      }catch(error){if(currentRoster.isConnected)rosterFeedback.textContent=error?.message||'Modification impossible. Réessaie.';}
      finally{changingRoster=false;if(currentRoster.isConnected){button.disabled=false;updateTeamSlotsStatus();}}
    };
    const captainPayment=$('#publicPayCaptain');
    const showCaptainPayment=async()=>{
      if(!validatedTeamCode || !creatorSel.disabled || !creatorSel.value)return;
      await bootState.openCaptainPayment(creatorSel.value);
      $('#publicCaptainPaymentBox')?.scrollIntoView({block:'center',behavior:'smooth'});
    };
    captainPayment.onclick=showCaptainPayment;
    $('#publicValidateTeamCode').onclick=async()=>{
      const code=codeInput.value.trim();
      if(!/^\d{6}$/.test(code)){codeStatus.textContent='Entre un code secret valide à 6 chiffres.';return}
      const {data,error}=await sb.rpc('public_validate_team_code',{p_token:token,p_tournament_id:regTour.id,p_code:code});
      if(!codeInput.isConnected||teamBuilderCard.classList.contains('hidden')||codeInput.value.trim()!==code)return;
      if(error||!data){codeStatus.textContent=error?.message||'Code équipe invalide ou non autorisé. Demande ton code à l’administrateur.';formAfterCode.classList.add('hidden');validatedTeamCode='';return}
      const ownerId=String(data);
      if(![...creatorSel.options].some(o=>o.value===ownerId)){
        codeStatus.textContent='Ce membre ne figure pas encore dans la liste. Actualise la page puis réessaie.';
        return;
      }
      validatedTeamCode=code;
      window.__swePublicTeamEditing=true;
      creatorSel.value=ownerId;
      creatorSel.disabled=true;
      const ownerName=players.find(x=>String(x.id)===ownerId)?.name||'membre';
      const existingTeam=ownTeam();
      if(existingTeam){
        codeStatus.innerHTML='🟢 Code validé pour <b>'+esc(ownerName)+'</b> · Gestion de <b>'+esc(existingTeam.name)+'</b>.';
        syncTeamIdentity();
      }else{
        codeStatus.textContent='🟢 Code validé pour '+ownerName+'. Tu peux maintenant composer ton équipe.';
        captainPayment.hidden=true;
      }
      rosterFeedback.textContent='';
      renderMates();
      formAfterCode.classList.remove('hidden');
      bootState.refresh?.();
      requestAnimationFrame(()=>formAfterCode.scrollIntoView({behavior:(matchMedia('(pointer:coarse)').matches?'auto':'smooth'),block:'start'}));
    };
    codeInput.addEventListener('input',()=>{
      if(validatedTeamCode&&codeInput.value.trim()!==validatedTeamCode){
        validatedTeamCode='';
        captainPayment.hidden=true;bootState.resetCaptainPayment?.();
        window.__swePublicTeamEditing=false;
        creatorSel.disabled=false;creatorSel.value='';
        const nameInput=$('#publicTeamName');nameInput.value='';nameInput.disabled=false;
        selectedTeamColor='';document.querySelectorAll('#publicTeamColorChoices [data-team-color]').forEach(b=>{b.disabled=false;b.style.outline='none';b.style.outlineOffset='0';});
        $('#publicTeamColorStatus').textContent='Aucune couleur sélectionnée.';
        currentRoster.hidden=true;currentRoster.replaceChildren();rosterFeedback.textContent='';
        guestsBox.innerHTML='<input data-team-guest placeholder="Nom de l’invité 1">';guestsBox.querySelectorAll('[data-team-guest]').forEach(input=>{addGuestLevelField(input);input.addEventListener('input',updateTeamSlotsStatus);});
        mateBox.replaceChildren();
        formAfterCode.classList.add('hidden');
        codeStatus.textContent='Le code a été modifié : valide-le à nouveau.';
      }
    });
    refreshTeamRoster=()=>renderMates(true);
    function renderMates(preserveDraft=false){
      const creator=creatorSel.value;
      if(!creator){mateBox.innerHTML='<p class="muted">Sélectionne d’abord ton nom.</p>';return}
      const registered=new Map(registrations.filter(r=>r.tournament_id===regTour.id && r.registration_status!=='cancelled' && (r.present || r.registration_status==='waitlist')).map(r=>[r.player_id,r]));
      const tourTeams=new Map(teams.filter(t=>t.tournament_id===regTour.id).map(t=>[t.id,t]));
      const assignedTeams=new Map(teamPlayers.filter(row=>tourTeams.has(row.team_id)).map(row=>[row.player_id,tourTeams.get(row.team_id)]));
      const invitations=new Map(teamInvitations.filter(i=>tourTeams.has(i.team_id)&&i.status==='pending').map(i=>[i.player_id,tourTeams.get(i.team_id)]));
      const existingTeam=[...tourTeams.values()].find(t=>t.created_by_player_id===creator&&t.is_preformed);
      const search=mateBox.querySelector('#publicTeamMateSearch');
      const query=preserveDraft ? search?.value||'' : '';
      const searchFocused=search && search===document.activeElement;
      const selected=new Set(preserveDraft ? [...mateBox.querySelectorAll('[data-team-mate]:checked')].map(cb=>cb.dataset.teamMate) : []);
      const agreed=new Set(preserveDraft ? [...mateBox.querySelectorAll('[data-team-consent]:checked')].map(cb=>cb.dataset.teamConsent) : []);
      const directRows=existingTeam?teamPlayers.filter(tp=>tp.team_id===existingTeam.id):[];
      const pendingRows=existingTeam?teamInvitations.filter(i=>i.team_id===existingTeam.id&&i.status==='pending'):[];
      const occupiedCount=directRows.length+pendingRows.length;
      const locked=teamEditorLocked();
      const removeButton=(id,pending)=>String(id)===String(creator)?'<span class="swe-team-captain">Capitaine</span>':locked?'':'<button type="button" data-remove-teammate="'+esc(id)+'" data-pending="'+pending+'" class="swe-team-remove">'+(pending?'Annuler':'Retirer')+'</button>';
      currentRoster.hidden=!existingTeam;
      if(existingTeam){
        syncTeamIdentity();
        const color=/^#[0-9a-f]{6}$/i.test(existingTeam.color||'')?existingTeam.color:'#00664d';
        const rows=directRows.map(tp=>{const pl=players.find(p=>p.id===tp.player_id);return '<li><div><b>'+esc(pl?.name||'Joueur')+'</b><small>Confirmé'+(pl?.is_group_member===false?' · Invité équipe':'')+'</small></div>'+removeButton(tp.player_id,false)+'</li>'}).join('');
        const pending=pendingRows.map(i=>{const pl=players.find(p=>p.id===i.player_id);return '<li><div><b>'+esc(pl?.name||'Joueur')+'</b><small>En attente d’accord</small></div>'+removeButton(i.player_id,true)+'</li>'}).join('');
        const html='<header style="--team-shirt:'+color+'"><div><small>MON ÉQUIPE</small><h3>'+esc(existingTeam.name)+'</h3></div><strong>'+occupiedCount+'/5</strong></header><div class="swe-team-manager-body"><p>'+ (locked?'Compositions verrouillées. Contacte l’administration.':occupiedCount>=5?'Ton équipe est complète. Retire un coéquipier pour libérer une place.':'Il reste '+Math.max(0,5-occupiedCount)+' place(s) à compléter.')+'</p><ul>'+rows+pending+'</ul><p class="swe-team-manager-note">'+(locked?'':'Retirer un joueur de l’équipe ne le désinscrit pas du tournoi. Les invités personnels sont gérés séparément.')+'</p></div>';
        if(currentRoster.innerHTML!==html)currentRoster.innerHTML=html;
      }else currentRoster.replaceChildren();
      const available=players.filter(pl=>registered.has(pl.id)||(pl.active&&pl.is_group_member!==false)).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
      function mateRow(pl){
        const team=assignedTeams.get(pl.id),invite=invitations.get(pl.id),reg=registered.get(pl.id);
        const waitlisted=reg?.registration_status==='waitlist';
        const eligibleMember=pl.active && pl.is_group_member!==false;
        const unavailable=pl.id===creator || !!team || !!invite || (waitlisted&&!eligibleMember) || (registrations.filter(r=>r.tournament_id===regTour.id&&r.present).length>=Number(regTour.max_players||35)&&!reg);
        let label='invitation à confirmer';
        if(team)label='Équipe '+team.name;
        else if(invite)label='Proposition en attente · '+invite.name;
        else if(waitlisted)label='Liste d’attente';
        else if(reg)label=reg.is_substitute?'inscrit · remplaçant':'déjà inscrit';
        if(pl.id===creator)label='Capitaine · '+label;
        return '<label class="row" style="justify-content:flex-start;margin:5px 0"><input type="checkbox" data-team-mate="'+esc(pl.id)+'" style="width:auto" '+(unavailable?'disabled':selected.has(pl.id)?'checked':'')+'><span>'+esc(pl.name)+' <span class="muted">• '+esc(label)+'</span></span></label>';
      }
      mateBox.innerHTML=(registered.has(creator)?'<div class="readonly-note" style="margin-bottom:10px">ℹ️ Ton inscription au SWÉ est conservée.</div>':'')+
        '<input id="publicTeamMateSearch" aria-label="Rechercher un joueur" placeholder="Rechercher un joueur" style="margin:8px 0;width:100%"><div id="publicTeamMateList">'+
        [true,false].map(registeredGroup=>'<b style="display:block;margin:12px 0 5px">'+(registeredGroup?'Joueurs inscrits au tournoi':'Membres du groupe non inscrits')+'</b>'+
          (available.filter(pl=>registered.has(pl.id)===registeredGroup).map(mateRow).join('')||'<p class="muted">Aucun joueur dans cette section.</p>')).join('')+'</div>';
      document.dispatchEvent(new Event('swe:team-mates-rendered'));
      mateBox.querySelectorAll('[data-team-consent]').forEach(cb=>{if(agreed.has(cb.dataset.teamConsent)&&!cb.disabled)cb.checked=true;});
      const filter=mateBox.querySelector('#publicTeamMateSearch');
      filter.value=query;
      filter.oninput=()=>{
        const needle=filter.value.trim().toLocaleLowerCase('fr');
        mateBox.querySelectorAll('[data-team-mate]').forEach(cb=>{
          const row=cb.closest('label'),hidden=!row.textContent.toLocaleLowerCase('fr').includes(needle);
          row.hidden=hidden;
          row.style.display=hidden?'none':'';
          const choices=row.nextElementSibling;
          if(choices?.querySelector('[data-team-consent]'))choices.style.display=!hidden&&cb.checked?'block':'none';
        });
      };
      if(query)filter.oninput();
      if(searchFocused)filter.focus({preventScroll:true});
      mateBox.querySelectorAll('[data-team-mate]').forEach(cb=>cb.onchange=()=>{
        const info=teamMateUsage();
        if(info.total>5){
          cb.checked=false;
          toast('Ton équipe est limitée à 5 places, confirmations en attente comprises.');
        }
        updateTeamSlotsStatus();
      });
      updateTeamSlotsStatus();
    }
    creatorSel.onchange=()=>renderMates();
    $('#publicTeamRefreshMates').onclick=async event=>{
      const button=event.currentTarget;
      button.disabled=true;
      try{await bootState.refresh?.();}finally{button.disabled=false;}
    };
    const guestsBox=$('#publicTeamGuests');

    function teamMateUsage(){
      const creator=creatorSel.value;
      const existingTeam=teams.find(t=>t.tournament_id===regTour.id&&String(t.created_by_player_id||'')===String(creator||'')&&t.is_preformed===true);
      const existingDirect=existingTeam?teamPlayers.filter(tp=>tp.team_id===existingTeam.id).length:1;
      const existingPending=existingTeam?teamInvitations.filter(i=>i.team_id===existingTeam.id&&i.status==='pending').length:0;
      const baseOccupied=existingTeam?(existingDirect+existingPending):1;
      const mateCount=[...mateBox.querySelectorAll('[data-team-mate]:checked')].length;
      const filledGuests=[...guestsBox.querySelectorAll('[data-team-guest]')].map(x=>x.value.trim()).filter(Boolean).length;
      const added=mateCount+filledGuests;
      const total=baseOccupied+added;
      return {mateCount,filledGuests,used:added,total,baseOccupied,remaining:Math.max(0,5-total)};
    }

    function updateTeamSlotsStatus(){
      const info=teamMateUsage(),locked=teamEditorLocked(),team=ownTeam(),full=info.baseOccupied>=5;
      const status=$('#publicTeamSlotsStatus');
      if(status)status.innerHTML='<b>'+info.total+'/5 places occupées ou réservées</b> • '+info.remaining+' place'+(info.remaining>1?'s':'')+' restante'+(info.remaining>1?'s':'');
      const submit=$('#publicCreateTeam');
      const quotaFull=registrations.filter(r=>r.tournament_id===regTour.id&&r.present).length>=Number(regTour.max_players||35);
      const creatorAlreadyRegistered=registrations.some(r=>r.tournament_id===regTour.id&&r.present&&String(r.player_id)===String(creatorSel.value));
      if(validatedTeamCode&&submit){
        submit.hidden=full||locked;
        submit.disabled=locked||savingTeam||changingRoster||full||info.total>5||(!!team&&info.used===0)||(quotaFull&&(!creatorAlreadyRegistered||info.filledGuests>0));
        submit.textContent=full?'✅ Équipe complète':team?'Enregistrer les nouveaux coéquipiers':'🔥 Valider mon équipe';
      }
      const additions=$('#publicTeamAdditions');if(additions)additions.hidden=!!validatedTeamCode&&(full||locked);
      currentRoster.querySelectorAll('[data-remove-teammate]').forEach(b=>b.disabled=locked||savingTeam||changingRoster);
      const addBtn=$('#publicAddTeamGuest');if(addBtn){
        addBtn.disabled=locked||info.remaining<=0||quotaFull||changingRoster||savingTeam;
        addBtn.textContent=info.remaining<=0?'Équipe complète (5 joueurs)':quotaFull?'Effectif du tournoi complet':'+ Ajouter un autre invité';
      }
      guestsBox.querySelectorAll('input,select').forEach(el=>el.disabled=locked||quotaFull||changingRoster||savingTeam);
    }

    $('#publicAddTeamGuest').onclick=()=>{
      const fields=[...guestsBox.querySelectorAll('[data-team-guest]')];
      const info=teamMateUsage();
      if(info.remaining<=0)return toast('Ton équipe est déjà complète ou toutes ses places sont réservées.');
      // Un champ vide déjà affiché ne consomme pas une place.
      const emptyField=fields.find(x=>!x.value.trim());
      if(emptyField){emptyField.focus();return}
      const input=document.createElement('input');
      input.setAttribute('data-team-guest','');
      input.placeholder='Nom de l’invité '+(fields.length+1);
      input.style.marginTop='8px';
      input.addEventListener('input',updateTeamSlotsStatus);
      guestsBox.appendChild(input);
      addGuestLevelField(input);
      input.focus();
      updateTeamSlotsStatus();
    };
    guestsBox.querySelectorAll('[data-team-guest]').forEach(input=>{addGuestLevelField(input);input.addEventListener('input',updateTeamSlotsStatus);});
    updateTeamSlotsStatus();

    let selectedTeamColor='';
    document.querySelectorAll('#publicTeamColorChoices [data-team-color]').forEach(btn=>{
      btn.onclick=()=>{
        selectedTeamColor=btn.dataset.teamColor;
        document.querySelectorAll('#publicTeamColorChoices [data-team-color]').forEach(b=>{
          b.style.outline=b===btn?'3px solid #0f5132':'none';
          b.style.outlineOffset=b===btn?'2px':'0';
        });
        const s=$('#publicTeamColorStatus');
        if(s)s.textContent='👕 Couleur choisie : '+btn.textContent;
      };
    });

    $('#publicCreateTeam').onclick=async()=>{
      const status=$('#publicTeamStatus');
      if(teamEditorLocked())return status.textContent='⛔ Les compositions sont verrouillées. Contacte l’administration.';
      const creator=creatorSel.value;
      const code=validatedTeamCode;
      const name=$('#publicTeamName').value.trim();
      const color=selectedTeamColor;
      if(!code)return status.textContent='Valide d’abord ton code secret équipe.';
      if(!creator)return status.textContent='Choisis ton nom.';
      if(!name)return status.textContent='Donne un nom à ton équipe.';
      if(!color)return status.textContent='Choisis la couleur des maillots de ton équipe.';
      const mates=[...mateBox.querySelectorAll('[data-team-mate]:checked')].map(x=>x.dataset.teamMate);
      const confirmed=[...mateBox.querySelectorAll('[data-team-consent]:checked')].map(input=>input.dataset.teamConsent).filter(id=>mates.includes(id));
      const guestFields=[...guestsBox.querySelectorAll('[data-team-guest]')].filter(input=>input.value.trim());
      const guests=guestFields.map(input=>input.value.trim());
      const levels=guestFields.map(input=>Number(input.nextElementSibling?.querySelector('select')?.value));
      if(levels.some(level=>!level))return status.textContent='Indique le niveau de chaque invité pour équilibrer les équipes.';
      const usage=teamMateUsage();
      if(usage.total>5)return status.textContent='Ton équipe ne peut pas dépasser 5 places, joueurs en attente compris.';
      if(savingTeam||changingRoster)return;
      const btn=$('#publicCreateTeam');btn.disabled=true;
      savingTeam=true;
      let error;
      try{
        ({error}=await registerWithCooler('register_team_with_guest_levels',{p_confirmed_player_ids:confirmed,p_levels:levels,
          p_token:token,p_tournament_id:regTour.id,p_player_id:creator,p_code:code,p_team_name:name,p_team_color:color,p_player_ids:mates,p_guest_names:guests
        }));
      }catch(cause){
        error=cause||new Error('Enregistrement indisponible. Réessaie.');
      }finally{
        savingTeam=false;
      }
      if(error){
        updateTeamSlotsStatus();
        const msg=String(error.message||'Enregistrement indisponible. Réessaie.');
        if(/déjà.*équipe|already.*team/i.test(msg))return status.textContent='Un des nouveaux joueurs sélectionnés appartient déjà à une autre équipe. Retire-le puis réessaie.';
        if(/déjà inscrit|already registered/i.test(msg))return status.textContent='Un joueur sélectionné est déjà inscrit. Il peut être ajouté uniquement s’il n’appartient pas déjà à une autre équipe.';
        return status.textContent=msg;
      }
      if(btn.isConnected&&!teamBuilderCard.classList.contains('hidden')&&validatedTeamCode===code){
        mateBox.querySelectorAll('[data-team-mate],[data-team-consent]').forEach(input=>input.checked=false);
        guestsBox.innerHTML='<input data-team-guest placeholder="Nom de l’invité 1">';
        guestsBox.querySelectorAll('[data-team-guest]').forEach(input=>{addGuestLevelField(input);input.addEventListener('input',updateTeamSlotsStatus);});
        rosterFeedback.textContent='Équipe enregistrée · '+name;
        status.textContent='';
        await bootState.refresh();
        if(btn.isConnected&&validatedTeamCode===code){
          renderMates();
          if(ownTeam()){syncTeamIdentity();currentRoster.scrollIntoView({block:'start',behavior:'smooth'});}
          updateTeamSlotsStatus();
        }
      }else await bootState.refresh();
    };
  }
  if(!window.__swePublicTeamEditing)renderPublicTeamBuilder();


  const TEAM_COLOR_META={
    '#111827':['Noir','Noirs','Noire','Noires'],
    '#2563eb':['Bleu','Bleus','Bleue','Bleues'],
    '#f8fafc':['Blanc','Blancs','Blanche','Blanches'],
    '#dc2626':['Rouge','Rouges'],
    '#16a34a':['Vert','Verts','Verte','Vertes'],
    '#eab308':['Jaune','Jaunes'],
    '#f97316':['Orange','Oranges'],
    '#7c3aed':['Violet','Violets','Violette','Violettes'],
    '#ec4899':['Rose','Roses'],
    '#78350f':['Marron','Marrons'],
    '#64748b':['Gris','Grise','Grises']
  };
  function inferredTeamColor(team){
    if(team?.color)return String(team.color).toLowerCase();
    const name=String(team?.name||'').trim().toLowerCase();
    for(const [hex,names] of Object.entries(TEAM_COLOR_META)){
      if(names.some(n=>n.toLowerCase()===name))return hex;
    }
    return '#eef2f3';
  }
  function teamColorLabel(team){
    const hex=inferredTeamColor(team);
    const meta=TEAM_COLOR_META[hex];
    return meta?meta[0]:'Non précisée';
  }
  function teamTextColor(hex){
    return ['#f8fafc','#eab308'].includes(hex)?'#111827':'#ffffff';
  }

  const pmap=new Map(players.map(x=>[x.id,x]));
  const tmap=new Map(teams.map(x=>[x.id,x]));

  // V40.02 — Vue publique dédiée aux Swés de Ligue : aucune donnée de tournoi classique.
  if(wantsLeagueSession&&regTour){
    const linkedLeague=leagues.find(l=>l.id===regTour.league_id)||null;
    const linkLeagueId=publicParams.get('league');
    if(!linkedLeague || (linkLeagueId&&linkLeagueId!==regTour.league_id)){
      $('#publicView').innerHTML='<header class="top"><h1><img src="./favicon.png?v=4100" class="brand-mark" alt="SWÉ">SWÉ TOURNAMENT 5/5</h1></header><div class="card"><h2 class="sectiontitle">Lien de Ligue indisponible</h2><p class="muted">Ce lien ne correspond pas à la Ligue de ce Swé. Aucun tournoi ne sera affiché à sa place.</p></div>';
      return;
    }

    const leagueTournamentIds=new Set(tournaments.filter(t=>t.format==='league'&&t.league_id===linkedLeague.id).map(t=>t.id));
    const leagueMatches=matches.filter(m=>leagueTournamentIds.has(m.tournament_id));
    const leagueMatchIds=new Set(leagueMatches.map(m=>m.id));
    const leagueTeamIds=new Set();
    leagueMatches.forEach(m=>{leagueTeamIds.add(m.home_team_id);leagueTeamIds.add(m.away_team_id);});
    const leaguePlayerIds=new Set(players.filter(pl=>pl.active&&pl.is_group_member!==false).map(pl=>pl.id));
    teamPlayers.filter(tp=>leagueTeamIds.has(tp.team_id)).forEach(tp=>leaguePlayerIds.add(tp.player_id));
    goals.filter(g=>leagueMatchIds.has(g.match_id)).forEach(g=>{if(g.scorer_player_id)leaguePlayerIds.add(g.scorer_player_id);if(g.assister_player_id)leaguePlayerIds.add(g.assister_player_id);});
    const stats=new Map(players.filter(pl=>leaguePlayerIds.has(pl.id)).map(pl=>[pl.id,{id:pl.id,name:pl.name,g:0,a:0,w:0}]));
    goals.filter(g=>leagueMatchIds.has(g.match_id)).forEach(g=>{if(!g.is_own_goal&&stats.has(g.scorer_player_id))stats.get(g.scorer_player_id).g++;if(g.assister_player_id&&stats.has(g.assister_player_id))stats.get(g.assister_player_id).a++;});
    for(const m of leagueMatches.filter(m=>m.status==='finished')){
      const diff=m.home_score-m.away_score;
      for(const tp of teamPlayers.filter(tp=>[m.home_team_id,m.away_team_id].includes(tp.team_id))){
        const row=stats.get(tp.player_id);if(!row)continue;
        const key=!diff?'n':(tp.team_id===m.home_team_id?diff:-diff)>0?'w':'d';
        row[key]=(row[key]||0)+1;
      }
    }
    function leagueRanks(arr,key){let prev=null,rank=0;return arr.sort((a,b)=>b[key]-a[key]||a.name.localeCompare(b.name)).map((x,i)=>{if(x[key]!==prev){rank=i+1;prev=x[key]}return {...x,rank};});}
    const scorers=leagueRanks([...stats.values()].filter(x=>x.g>0),'g');
    const assists=leagueRanks([...stats.values()].filter(x=>x.a>0),'a');
    const winners=leagueRanks([...stats.values()].filter(x=>x.w||x.n||x.d),'w');

    const sessionRegs=registrations.filter(r=>r.tournament_id===regTour.id);
    let confirmed=sessionRegs.filter(r=>r.present&&r.registration_status!=='waitlist').length;
    const waiting=sessionRegs.filter(r=>r.registration_status==='waitlist').length;
    const leagueMembers=players.filter(pl=>pl.active&&pl.is_group_member!==false).sort((a,b)=>a.name.localeCompare(b.name));

    const sessions=tournaments.filter(t=>t.format==='league'&&t.league_id===linkedLeague.id).sort((a,b)=>String(a.tournament_date).localeCompare(String(b.tournament_date)));
    const played=sessions.filter(s=>leagueMatches.some(m=>m.tournament_id===s.id&&m.status==='finished'));
    const latestSession=played.length?played[played.length-1]:null;
    const latestMatch=latestSession?(leagueMatches.filter(m=>m.tournament_id===latestSession.id).pop()||null):null;

    let lastSweHtml='<div class="card" style="background:#f8fbf9"><h2 class="sectiontitle">🔥 Dernier Swé de la Ligue</h2><p class="muted">Aucun match n’a encore été joué dans cette Ligue. Aucune équipe de tournoi n’est affichée.</p></div>';
    if(latestSession&&latestMatch){
      const home=tmap.get(latestMatch.home_team_id),away=tmap.get(latestMatch.away_team_id);
      const teamCard=team=>{if(!team)return '';const members=teamPlayers.filter(tp=>tp.team_id===team.id).map(tp=>pmap.get(tp.player_id)).filter(Boolean);return '<div class="public-team-card"><div class="public-team-head"><b>'+esc(team.name)+'</b></div><div class="public-team-players">'+(members.map(pl=>'<div class="public-team-player swe-player-with-avatar">'+playerAvatarHtml(pl)+esc(pl.name)+'</div>').join('')||'<div class="muted">Composition non enregistrée</div>')+'</div></div>';};
      lastSweHtml='<div class="card"><h2 class="sectiontitle">🔥 Dernier Swé de la Ligue</h2><div class="muted">'+esc(latestSession.name||latestSession.tournament_date)+' • '+esc(latestSession.tournament_date)+'</div><div class="player" style="margin-top:10px"><div class="row" style="justify-content:space-between;gap:8px"><b>'+esc(home?.name||'Équipe A')+'</b><span class="score">'+Number(latestMatch.home_score||0)+' - '+Number(latestMatch.away_score||0)+'</span><b>'+esc(away?.name||'Équipe B')+'</b></div></div><div style="display:flex;gap:12px;overflow-x:auto;margin-top:12px">'+teamCard(home)+teamCard(away)+'</div></div>';
    }

    const size73=Number(regTour.team_size)||5,cap73=Number(regTour.max_players)||size73*2;
    const date73=(s,style='long')=>new Date(s+'T12:00:00').toLocaleDateString('fr-FR',{dateStyle:style});
    let closed73=!regTour.registration_open||regTour.status==='finished'||(regTour.registration_deadline&&Date.parse(regTour.registration_deadline)<=Date.now());
    let full73=confirmed>=cap73;
    const wait73=r=>r.registration_status==='waitlist';
    let list73=sessionRegs.filter(r=>r.present||r.registration_status==='waitlist').sort((a,b)=>Number(!!wait73(a))-Number(!!wait73(b)));
    const fees73=Number(regTour.entry_fee_cents||0);
    const top73=(title,rows,key)=>'<section><h3>'+title+'</h3>'+ (rows.map(r=>'<div class="top73"><span>'+r.rank+' · '+esc(r.name)+'</span><b>'+r[key]+'</b></div>').join('')||'<p>En attente du premier résultat</p>')+'</section>';
    $('#publicView').innerHTML=`
    <div id="sheet73">
     <div class="banner73">
      <div class="brand73"><i>SWÉ</i><span>${esc(linkedLeague.name)}</span></div>
      <h1>${esc(regTour.name||'SWÉ de ligue')}</h1>
      <div class="when73"><b>${size73}v${size73}</b><span>${date73(regTour.tournament_date,'full')} · ${esc(regTour.start_time?.slice(0,5)||'Heure à préciser')}</span></div>
     </div>
     <div class="capacity73"><div><strong>${confirmed} / ${cap73} confirmés</strong><b>${closed73?'Inscriptions closes':full73?'Complet':(cap73-confirmed)+' place'+(cap73-confirmed>1?'s':'')+' disponible'+(cap73-confirmed>1?'s':'')}</b></div>
      <progress aria-label="Places confirmées" value="${confirmed}" max="${cap73}"></progress></div>
     <div id="clock76" class="panel73" ${closed73||!regTour.registration_deadline?'hidden':'data-registration-deadline="'+esc(regTour.registration_deadline)+'"'}></div>
     <a id="live74" hidden target="_blank" rel="noopener">● &nbsp; Suivre le tirage en direct ↗</a>
     <div class="split73">
      <div>
       <section class="panel73 venue73"><small>Rendez-vous</small><h2>${esc(regTour.venue||'Terrain à préciser')}</h2>
       ${regTour.share_location!==false&&regTour.venue_address?'<p>'+esc(regTour.venue_address)+'</p>':''}
       ${regTour.reservation_reference?'<p>Réservation · '+esc(regTour.reservation_reference)+'</p>':''}
       <p>Environ 60 min · <strong>${fees73?(fees73/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})+' par joueur':'Gratuit'}</strong></p><div id="route73"></div></section>
       <section class="panel73"><small>Participation</small><h2><label for="leagueSessionPublicPlayer">Ton inscription</label></h2>
       <select id="leagueSessionPublicPlayer"><option value="">Choisis ton nom</option>${leagueMembers.map(pl=>'<option value="'+esc(pl.id)+'">'+esc(pl.name)+'</option>').join('')}</select>
       <p id="hint73"></p>
       <button id="leagueSessionPublicJoin">Je participe</button><button id="leagueSessionPublicLeave">Je ne participe pas</button>
       <div id="leagueSessionPublicStatus" role="status"></div><div id="publicIce70" class="ice70" hidden></div></section>
      </div>
      <section class="panel73 roster73"><small>Feuille de match</small><h2>Joueurs confirmés <span id="total74">${list73.length}</span></h2><div id="leagueSessionPublicRegistered"></div><h2 class="queue74">Liste d’attente <span id="num74"></span></h2><p>Si une place se libère, le premier de la liste est inscrit automatiquement.</p><div id="queue74"></div></section>
     </div>
     <details class="panel73"><summary>Classement et statistiques de la ligue</summary><p>${esc(linkedLeague.name)} · Du ${date73(linkedLeague.starts_on)}${linkedLeague.ends_on?' au '+date73(linkedLeague.ends_on):' à aujourd’hui'}</p>
     <h3>Classement individuel</h3><p>Matchs joués · Victoires · Nuls · Défaites</p>
     ${table66(winners.map(x=>({player_name:x.name,v:x.w,n:x.n||0,d:x.d||0})))}
     <div class="tops73">${top73('Buteurs',scorers,'g')}${top73('Passeurs',assists,'a')}</div>${lastSweHtml}</details>
    </div>`;
    const people74=rows=>rows.map((r,i)=>{
     const pl=pmap.get(r.player_id);
     return '<div class="person73" data-pid="'+esc(r.player_id)+'"><small>'+(i+1)+'</small>'+rosterPhoto39(pl||{name:'Joueur'})+'<strong>'+esc(pl?.name||'Joueur')+'</strong><span class="'+(wait73(r)?'sub73':'')+'">'+(wait73(r)?'En attente':'Confirmé')+'</span></div>'
    }).join('');
    function renderRegistered(){
      const main=list73.filter(r=>!wait73(r)),queue=list73.filter(wait73);
      confirmed=main.length;full73=confirmed>=cap73;
      $('#total74').textContent=confirmed;$('#num74').textContent=queue.length;
      $('#leagueSessionPublicRegistered').innerHTML=people74(main)||'<p>Sois le premier à rejoindre ce SWÉ.</p>';
      $('#queue74').innerHTML=people74(queue)||'<p>Aucun joueur en attente.</p>';
      $('#sheet73 progress').value=confirmed;
      $('#sheet73 .capacity73 strong').textContent=confirmed+' / '+cap73+' confirmés';
      const n=cap73-confirmed;
      $('#sheet73 .capacity73 b').textContent=closed73?'Inscriptions closes':full73?'Complet':n+(n===1?' place libre':' places libres');
    }
    const sel70=$('#leagueSessionPublicPlayer');
    const key70='leagueJoined:'+regTour.id;
    try{
      const joined=sessionStorage.getItem(key70);sessionStorage.removeItem(key70);
      if(joined&&sessionRegs.some(r=>r.player_id===joined&&r.present))sel70.value=joined;
    }catch{}
    mountIce70($('#publicIce70'),regTour,token,sel70,sb);
    const route70=regTour.venue_latitude!=null&&regTour.venue_longitude!=null?regTour.venue_latitude+','+regTour.venue_longitude:regTour.venue_address||regTour.venue;
    if(route70&&regTour.share_location!==false&&!$('#publicView [data-swe-nav46]')){
      const links=document.createElement('div');links.dataset.sweNav46='';links.className='row';
      for(const [name,url] of [['Google Maps','https://www.google.com/maps/search/?api=1&query='],['Waze','https://waze.com/ul?navigate=yes&q=']]){
       const a=document.createElement('a');a.textContent=name+' ↗';a.href=url+encodeURIComponent(route70);a.target='_blank';a.rel='noopener noreferrer';links.append(a)
      }
      $('#route73').append(links);
    }
    renderRegistered();
    function sync73(){
      const pid=sel70.value,row=list73.find(r=>r.player_id===pid),join=$('#leagueSessionPublicJoin'),leave=$('#leagueSessionPublicLeave');
      $('#hint73').textContent=row?(wait73(row)?'Liste d’attente · position '+(list73.filter(wait73).indexOf(row)+1):'Ta place est confirmée.'):(closed73?'':full73?'Le match est complet. Tu peux rejoindre la liste d’attente.':'Sélectionne ton nom pour confirmer ta présence.');
      join.hidden=!!row||!!closed73;leave.hidden=!!closed73;
      join.disabled=leave.disabled=!pid||!!closed73;
      join.textContent=full73?'Rejoindre la liste d’attente':'Je participe';
      leave.textContent=row?'Me désinscrire':'Je ne participe pas';
      document.querySelectorAll('#sheet73 .person73').forEach(el=>el.classList.toggle('me73',el.dataset.pid===pid));
      if(!closed73)$('#leagueSessionPublicStatus').textContent='';
    }
    sel70.addEventListener('change',sync73);sync73();
    let last74='';
    async function refresh74(){
      if(!sel70.isConnected)return;
      try{
        if(document.hidden)return;
        const {data,error}=await sb.rpc('league_state74',{tid74:regTour.id,token74:token});
        if(error||!data||!sel70.isConnected||last74===JSON.stringify(data))return;
        last74=JSON.stringify(data);
        const link=$('#live74'),pid=sel70.value,wasWaiting=list73.some(r=>r.player_id===pid&&wait73(r));
        link.hidden=!data.token;
        if(data.token)link.href='/tirage66.html#'+data.token;else link.removeAttribute('href');
        closed73=!data.open;$('#clock76').hidden=closed73||!regTour.registration_deadline;list73=data.players||[];
        renderRegistered();sync73();
        if(closed73)$('#leagueSessionPublicStatus').textContent='Inscriptions closes.';
        if(wasWaiting&&list73.some(r=>r.player_id===pid&&!wait73(r)))$('#leagueSessionPublicStatus').textContent='Une place se libère, tu es inscrit !';
      }finally{if(sel70.isConnected)setTimeout(refresh74,15000)}
    }
    refresh74();
    if(!regTour.registration_open||regTour.status==='finished'||(regTour.registration_deadline&&Date.parse(regTour.registration_deadline)<=Date.now())){
      for(const id of ['leagueSessionPublicJoin','leagueSessionPublicLeave'])$('#'+id).disabled=true;
      $('#leagueSessionPublicStatus').textContent='Inscriptions closes.';
    }
    $('#leagueSessionPublicJoin').onclick=async()=>{const pid=$('#leagueSessionPublicPlayer').value;if(!pid)return $('#leagueSessionPublicStatus').textContent='Choisis ton nom.';const b=$('#leagueSessionPublicJoin');b.disabled=true;const {data,error}=await registerWithCooler('public_tournament_registration',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_action:'join'});b.disabled=false;if(error)return $('#leagueSessionPublicStatus').textContent=error.message;$('#leagueSessionPublicStatus').textContent=data?.status==='waitlist'?'🟠 Tu es sur la liste d’attente.':'🟢 Inscription au Swé confirmée !';try{sessionStorage.setItem(key70,pid)}catch{}setTimeout(()=>location.reload(),450);};
    $('#leagueSessionPublicLeave').onclick=async()=>{const pid=$('#leagueSessionPublicPlayer').value;if(!pid)return $('#leagueSessionPublicStatus').textContent='Choisis ton nom.';const b=$('#leagueSessionPublicLeave');b.disabled=true;const {error}=await sb.rpc('public_tournament_registration',{p_token:token,p_tournament_id:regTour.id,p_player_id:pid,p_action:'absent'});b.disabled=false;if(error)return $('#leagueSessionPublicStatus').textContent=error.message;$('#leagueSessionPublicStatus').textContent='Inscription retirée.';setTimeout(()=>location.reload(),450);};
    return;
  }

  function tournamentStandings(tournamentId){
    const ft=tournaments.find(t=>t.id===tournamentId);if(ft?.format==='fast_conquest'&&ft.rotation_state?.fast_conquest&&window.SWE_FAST_ENGINE){const fs=ft.rotation_state.fast_conquest,rows=window.SWE_FAST_ENGINE.standings(fs),ids=fs.finalRanking||fs.ranking||rows.map(r=>r.id);return ids.map(id=>{const r=rows.find(r=>r.id===id);return {...r,id,name:teams.find(t=>t.id===id)?.name||'Équipe',mj:r.played,v:r.wins,n:r.draws,d:r.losses,bp:r.for,bc:r.against,pts:r.points}})}
    const tt=teams.filter(x=>x.tournament_id===tournamentId);
    const rows=tt.map(x=>({id:x.id,name:x.name,mj:0,v:0,n:0,d:0,bp:0,bc:0,pts:0}));
    const map=new Map(rows.map(x=>[x.id,x]));
    const tournamentMatches=matches.filter(m=>m.tournament_id===tournamentId);
    const kingScoring=globalThis.SWEKingScoring.create(ft,tournamentMatches,{legacyTieBreak:false});
    tournamentMatches.filter(m=>!kingScoring.king||m.status==='finished').forEach(m=>{
      const home=map.get(m.home_team_id),away=map.get(m.away_team_id); if(!home||!away)return;
      home.mj++;away.mj++;home.bp+=Number(m.home_score||0);home.bc+=Number(m.away_score||0);away.bp+=Number(m.away_score||0);away.bc+=Number(m.home_score||0);
      const winner=kingScoring.winner(m),winPoints=kingScoring.victoryPoints(m);
      if(winner===m.home_team_id){home.v++;away.d++;home.pts+=winPoints}
      else if(winner===m.away_team_id){away.v++;home.d++;away.pts+=winPoints}
      else{home.n++;away.n++;home.pts++;away.pts++}
    });
    rows.sort((a,b)=>b.pts-a.pts||(b.bp-b.bc)-(a.bp-a.bc)||b.bp-a.bp||a.name.localeCompare(b.name));
    return rows;
  }

  // Only award winners and the team of the previous tournament, no season ranking.
  function previousTournamentForDistinctions(){
    const compare=(a,b)=>String(b.tournament_date||'').localeCompare(String(a.tournament_date||''))||
      String(b.start_time||'').localeCompare(String(a.start_time||''))||String(b.created_at||'').localeCompare(String(a.created_at||''))||String(b.id).localeCompare(String(a.id));
    return tournaments.filter(t=>t.status==='finished'&&t.format!=='league'&&t.teams_published_at&&!/^TEST(?:\b|[\s—-])/i.test(String(t.name||''))&&
      (!regTour||(String(t.id)!==String(regTour.id)&&(String(t.tournament_date||'')<String(regTour.tournament_date||'')||
       (t.tournament_date===regTour.tournament_date&&t.start_time&&regTour.start_time&&String(t.start_time)<String(regTour.start_time))))))
      .sort(compare)[0]||null;
  }
  function showAward152(id,rows,key,unit){
    const box=$('#'+id);if(!box)return;
    const card=box.closest('.card');
    card?.classList.toggle('hidden',!rows.length);
    box.innerHTML=rows.map(x=>{
      const profile=players.find(p=>String(p.id)===String(x.id))||x;
      return '<div class="sp-award-person">'+playerAvatarHtml(profile,'md')+'<div class="sp-award-copy"><strong>'+esc(x.name)+'</strong><span>'+Number(x[key])+' '+unit(Number(x[key]))+'</span></div></div>';
    }).join('');
  }
  function refreshPreviousDistinctions(){
    const intro=$('#publicPreviousDistinctionsIntro'),topBox=$('#publicTournamentTopFive');
    const previous=regTour?.format==='league'?null:previousTournamentForDistinctions();
    const matchIds=new Set(matches.filter(m=>String(m.tournament_id)===String(previous?.id)&&m.status==='finished').map(m=>String(m.id)));
    const priorMatches=matches.filter(m=>matchIds.has(String(m.id))),priorGoals=goals.filter(g=>matchIds.has(String(g.match_id))),priorAssignments=matchAssignments.filter(a=>matchIds.has(String(a.match_id)));
    const stats=new Map(players.map(x=>[String(x.id),{id:x.id,name:x.name,g:0,a:0}]));
    for(const g of priorGoals){if(g.is_own_goal)continue;const scorer=stats.get(String(g.scorer_player_id)),assister=stats.get(String(g.assister_player_id));if(scorer)scorer.g++;if(assister)assister.a++;}
    const awardWinners=key=>{const values=[...stats.values()].filter(x=>x[key]>0);const high=Math.max(0,...values.map(x=>x[key]));return values.filter(x=>x[key]===high).sort((a,b)=>String(a.name).localeCompare(String(b.name),'fr'));};
    const scorers=awardWinners('g'),assists=awardWinners('a');
    const partial=!!previous&&tournamentInterrupted(previous);
    if(intro){
      intro.classList.toggle('hidden',!previous||!matchIds.size);
      const name=previous?esc(previous.name||'Tournoi du '+(previous.tournament_date||'')):'';
      const date=previous?esc(String(previous.tournament_date||'').split('-').reverse().join('/')):'';
      intro.innerHTML='<div class="sp-award-header-copy"><h2 class="sectiontitle">Distinctions du précédent tournoi</h2><p>'+name+(date?' · '+date:'')+(partial?' · Bilan partiel':'')+'</p></div><span class="sp-award-trophy" aria-hidden="true">🏆</span>';
    }
    const input={tournament:previous,matches:priorMatches,goals:priorGoals,assignments:priorAssignments,players,teams};
    const mvp=previous&&publicPlayerRatingsEnabled&&window.SWETournamentMVP?window.SWETournamentMVP.calculate(input).filter(x=>x.eligible!==false).slice(0,5):[];
    const keepers=previous&&publicPlayerRatingsEnabled&&Number(previous.rating_version)===2?(window.SWERatingV2?.keeperRows(input)||[]).filter(x=>x.cleanSheets>0):[];
    const keeperWinners=keepers.filter(x=>x.cleanSheets===keepers[0]?.cleanSheets);
    showAward152('publicSeasonScorers',scorers,'g',n=>'but'+(n>1?'s':''));
    showAward152('publicSeasonAssists',assists,'a',n=>'passe'+(n>1?'s':'')+' décisive'+(n>1?'s':''));
    showAward152('publicPreviousKeeper',keeperWinners,'cleanSheets',n=>'match'+(n>1?'s':'')+' sans but encaissé');
    if(topBox){
      topBox.classList.toggle('hidden',!mvp.length);
      const html='<header class="sp-honour-head"><div><h2>'+(partial?'Meilleures performances de la semaine dernière':mvp.length===5?'Équipe de la semaine dernière':'Joueurs de la semaine dernière')+'</h2><p>'+(mvp.length===5?'Les cinq meilleures notes du tournoi · placement illustratif':'Les meilleures notes du tournoi')+'</p></div></header>'+
        (mvp.length?'<div class="sp-honour-pitch" aria-label="Sélection des meilleurs joueurs du précédent tournoi">'+
          '<div class="sp-honour-lines" aria-hidden="true"><i class="sp-field-half"></i><i class="sp-field-circle"></i><i class="sp-field-dot"></i><i class="sp-field-box sp-field-box-a"></i><i class="sp-field-box sp-field-box-b"></i><i class="sp-goal-box sp-goal-box-a"></i><i class="sp-goal-box sp-goal-box-b"></i></div>'+
          '<div class="sp-honour-team'+(mvp.length===5?' is-five':'')+'">'+mvp.map((x,i)=>{
            const profile=players.find(p=>String(p.id)===String(x.id))||x;
            const mvpWinner=i===0&&!partial;
            return '<article class="sp-honour-player sp-honour-slot-'+(i+1)+(mvpWinner?' is-mvp':'')+'">'+
              (mvpWinner?'<span class="sp-honour-mvp">★ MVP</span>':'')+
              '<div class="sp-honour-avatar">'+playerAvatarHtml(profile,'md')+'</div>'+
              '<strong class="sp-honour-name">'+esc(x.name)+'</strong>'+
              '<span class="sp-honour-rating">'+x.avg.toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+'<small>/10</small></span>'+
              '<span class="sp-honour-stats">'+x.matches+' match'+(x.matches>1?'s':'')+' <span aria-label="'+x.g+' buts">⚽ '+x.g+'</span> <span aria-label="'+x.a+' passes décisives">🎯 '+x.a+'</span></span></article>';
          }).join('')+'</div></div>':'');
      if(topBox.innerHTML!==html)topBox.innerHTML=html;
    }
    $('#registrationSeasonRankings')?.classList.toggle('hidden',!previous||!matchIds.size||(!scorers.length&&!assists.length&&!keeperWinners.length&&!mvp.length));
  }
  refreshSeasonRankings=refreshPreviousDistinctions;
  refreshPreviousDistinctions();

  const historySeason=regTour?.season_id||seasons.find(s=>s.is_active)?.id||null;
  const finishedHistory=tournaments.filter(t=>t.status==='finished'&&t.format!=='league'&&(!historySeason||t.season_id===historySeason));
  // Sur un lien d’inscription, la composition à afficher est celle du tournoi ouvert, jamais celle d’un ancien tournoi terminé.
  const latest=regTour||finishedHistory[0]||null;
  if(latest){
    const lteams=latest.teams_published_at?teams.filter(x=>x.tournament_id===latest.id):[];
    const lm=matches.filter(m=>m.tournament_id===latest.id).sort((a,b)=>(a.match_order||0)-(b.match_order||0));
    const latestMatchIds=new Set(lm.map(m=>m.id));

    const tournamentGoalStats=new Map(players.map(x=>[x.id,{id:x.id,name:x.name,g:0,a:0,guest:x.is_group_member===false}]));
    goals.filter(g=>latestMatchIds.has(g.match_id)).forEach(g=>{
      if(!g.is_own_goal&&tournamentGoalStats.has(g.scorer_player_id))tournamentGoalStats.get(g.scorer_player_id).g++;
      if(g.assister_player_id&&tournamentGoalStats.has(g.assister_player_id))tournamentGoalStats.get(g.assister_player_id).a++;
    });
    let tournamentScorers=[...tournamentGoalStats.values()].filter(x=>x.g)
      .sort((a,b)=>b.g-a.g||b.a-a.a||a.name.localeCompare(b.name));
    let tPrev=null,tRank=0;
    tournamentScorers=tournamentScorers.map((x,i)=>{
      if(x.g!==tPrev){tRank=i+1;tPrev=x.g}
      return {...x,rank:tRank};
    });
    let publicTournamentScorersExpanded=false;
    const renderTournamentScorers=()=>{
      const visible=publicTournamentScorersExpanded?tournamentScorers:tournamentScorers.slice(0,10);
      $('#publicTournamentScorers').innerHTML=visible.map(x=>
        '<div class="rank '+(x.guest?'guest-row':'')+'"><b>'+x.rank+'</b><span>'+esc(x.name)+(x.guest?' <span class="guest-badge">Invité</span>':'')+'</span><b class="right">'+x.g+' but'+(x.g>1?'s':'')+'</b></div>'
      ).join('')||'<p class="muted">Aucun but enregistré.</p>';
    };
    renderTournamentScorers();

    let tournamentAss=[...tournamentGoalStats.values()].filter(x=>x.a)
      .sort((a,b)=>b.a-a.a||b.g-a.g||a.name.localeCompare(b.name));
    let taPrev=null,taRank=0;
    tournamentAss=tournamentAss.map((x,i)=>{
      if(x.a!==taPrev){taRank=i+1;taPrev=x.a}
      return {...x,rank:taRank};
    });
    let publicTournamentAssistsExpanded=false;
    const renderTournamentAssists=()=>{
      const visible=publicTournamentAssistsExpanded?tournamentAss:tournamentAss.slice(0,10);
      $('#publicTournamentAssists').innerHTML=visible.map(x=>
        '<div class="rank '+(x.guest?'guest-row':'')+'"><b>'+x.rank+'</b><span>'+esc(x.name)+(x.guest?' <span class="guest-badge">Invité</span>':'')+'</span><b class="right">'+x.a+' passe'+(x.a>1?'s':'')+'</b></div>'
      ).join('')||'<p class="muted">Aucune passe enregistrée.</p>';
    };
    renderTournamentAssists();
    const btnTournamentScorers=$('#togglePublicTournamentScorers');
    if(btnTournamentScorers){
      btnTournamentScorers.classList.toggle('hidden',tournamentScorers.length<=10);
      btnTournamentScorers.onclick=()=>{publicTournamentScorersExpanded=!publicTournamentScorersExpanded;renderTournamentScorers();btnTournamentScorers.textContent=publicTournamentScorersExpanded?'Réduire':'Développer';};
    }
    const btnTournamentAssists=$('#togglePublicTournamentAssists');
    if(btnTournamentAssists){
      btnTournamentAssists.classList.toggle('hidden',tournamentAss.length<=10);
      btnTournamentAssists.onclick=()=>{publicTournamentAssistsExpanded=!publicTournamentAssistsExpanded;renderTournamentAssists();btnTournamentAssists.textContent=publicTournamentAssistsExpanded?'Réduire':'Développer';};
    }
    if(publicPlayerRatingsEnabled){
      const wrap=$('#publicTournamentTopPlayerWrap'),boxTop=$('#publicTournamentTopPlayers'),btnTop=$('#togglePublicTournamentTopPlayers');
      if(wrap)wrap.classList.remove('hidden');
      const topTournament=Number(latest.rating_version)===2&&window.SWETournamentMVP?window.SWETournamentMVP.calculate({tournament:latest,matches:lm,goals,assignments:matchAssignments,players,teams:lteams}).filter(x=>x.eligible!==false):topPlayersFromData(lm,goals,matchAssignments,players,new Set([latest.id]));
      let publicTournamentTopExpanded=false;
      const renderTournamentTop=()=>{
        const visible=publicTournamentTopExpanded?topTournament:topTournament.slice(0,10);
        if(boxTop)boxTop.innerHTML=visible.map((x,i)=>{
          const pos=topTournament.indexOf(x)+1;
          return '<div class="rank '+(x.guest?'guest-row':'')+'"><b>'+(pos===1?'👑':pos)+'</b><span><b>'+esc(x.name)+'</b>'+(x.guest?' <span class="guest-badge">Invité</span>':'')+'<div class="muted">'+x.matches+' match'+(x.matches>1?'s':'')+' • ⚽ '+x.g+' • 🎯 '+x.a+'</div></span><b class="right">⭐ '+x.avg.toFixed(1)+'</b></div>';
        }).join('')||'<p class="muted">Aucune note disponible.</p>';
        if(btnTop){btnTop.classList.toggle('hidden',topTournament.length<=10);btnTop.textContent=publicTournamentTopExpanded?'Réduire':'Développer';}
      };
      renderTournamentTop();
      if(btnTop)btnTop.onclick=()=>{publicTournamentTopExpanded=!publicTournamentTopExpanded;renderTournamentTop();};
    }
    const publicKingScoring=globalThis.SWEKingScoring.create(latest,lm);
    const trs=lteams.map(x=>({id:x.id,name:x.name,mj:0,v:0,n:0,d:0,bp:0,bc:0,pts:0}));
    const trm=new Map(trs.map(x=>[x.id,x]));
    lm.filter(m=>m.status==='finished').forEach(m=>{
      const h=trm.get(m.home_team_id),a=trm.get(m.away_team_id);if(!h||!a)return;
      const winPoints=publicKingScoring.victoryPoints(m);
      h.mj++;a.mj++;h.bp+=m.home_score;h.bc+=m.away_score;a.bp+=m.away_score;a.bc+=m.home_score;
      const winner=publicKingScoring.winner(m);
      if(winner===m.home_team_id){h.v++;a.d++;h.pts+=winPoints}
      else if(winner===m.away_team_id){a.v++;h.d++;a.pts+=winPoints}
      else{h.n++;a.n++;h.pts++;a.pts++}
    });
    trs.sort((a,b)=>b.pts-a.pts||(b.bp-b.bc)-(a.bp-a.bc)||b.bp-a.bp||a.name.localeCompare(b.name));
    $('#publicTeamRanking').innerHTML=(tournamentInterrupted(latest)?'<p><b>Classement partiel · Aucun vainqueur</b></p>':'')+trs.map((x,i)=>'<div class="rank"><b>'+(!tournamentInterrupted(latest)&&i===0?'👑':(i+1))+'</b><span><b>'+esc(x.name)+'</b><div class="muted">'+x.mj+' MJ • '+x.v+' V • '+x.n+' N • '+x.d+' D • '+x.bp+' BP • '+x.bc+' BC • Diff '+((x.bp-x.bc)>=0?'+':'')+(x.bp-x.bc)+'</div></span><b class="right">'+x.pts+' pts</b></div>').join('')||'<p class="muted">Aucun classement disponible.</p>';

    const championTeamId=!tournamentInterrupted(latest)&&trs.length?trs[0].id:null;
    $('#publicTeams').innerHTML=lteams.map(team=>{
      const bg=inferredTeamColor(team),fg=teamTextColor(bg),label=teamColorLabel(team);
            const playersHtml=teamPlayers.filter(tp=>tp.team_id===team.id).map(tp=>{const pl=pmap.get(tp.player_id);return pl?'<div class="public-team-player swe-player-with-avatar">'+playerAvatarHtml(pl)+esc(pl.name)+(pl.is_group_member===false?' <span class="guest-badge">Guest</span>':'')+'</div>':''}).join('');
      const crown=team.id===championTeamId?'👑 ':'';
      const champ=team.id===championTeamId?'<div class="public-team-shirt">🏆 Équipe victorieuse</div>':'';
      const avg=Number(team.team_score||0)>0?'<div class="public-team-average">🐶⚽ <b>Note équipe évaluée par Chien Boul Academy : '+(Number(team.team_score)*2).toFixed(1)+'/10</b>'+(team.mention?' • '+esc(team.mention):'')+'</div>':'';return '<div class="public-team-card"><div class="public-team-head" style="background:'+bg+';color:'+fg+'"><div>'+crown+esc(team.name)+'</div>'+champ+'<div class="public-team-shirt">👕 Maillots : '+esc(label)+'</div></div>'+avg+'<div class="public-team-players">'+(playersHtml||'<div class="muted">Aucun joueur</div>')+'</div></div>';
    }).join('')||(publicTeamReviewEnabled&&['pending','redraw_requested'].includes(publicTeamReviewStates.find(x=>String(x.tournament_id)===String(latest.id))?.status)?'<div class="public-review-wait"><b>🗳️ Composition en validation</b><div>Les co-gestionnaires présents disposent d’une heure pour donner leur avis. Les équipes seront visibles après publication par l’administrateur.</div></div>':'<p class="muted">Les compositions seront affichées après publication par l’administrateur.</p>');
    const publicAssigned=new Set(teamPlayers.map(x=>String(x.player_id)));
    const publicSubs=registrations.filter(r=>r.tournament_id===latest.id&&r.present&&r.is_substitute&&r.registration_status!=='waitlist'&&!publicAssigned.has(String(r.player_id))).map(r=>pmap.get(r.player_id)).filter(Boolean);
    if(latest.teams_published_at&&publicSubs.length)$('#publicTeams').insertAdjacentHTML('beforeend','<div class="public-common-subs"><b>🟠 Remplaçants communs</b><div class="muted">Ils peuvent jouer pour n’importe quelle équipe.</div><div>'+publicSubs.map(pl=>'<span>'+esc(pl.name)+'</span>').join('')+'</div></div>');
    $('#publicResults').innerHTML=lm.map((m,i)=>{
      const mg=goals.filter(g=>g.match_id===m.id);
      const goalBlock=(teamId)=>{
        const rows=mg.filter(g=>String(g.team_id)===String(teamId)).map(g=>{
          const scorer=pmap.get(g.scorer_player_id);
          const assister=g.assister_player_id?pmap.get(g.assister_player_id):null;
          return '<div class="small" style="margin-top:5px">⚽ '+(g.is_own_goal?'<span class="swe-csc-badge" title="But contre son camp">CSC</span> ':'')+esc(scorer?.name||'?')+(g.is_own_goal?' <span class="muted">• but pour l’équipe adverse</span>':(assister?' <span class="muted">← '+esc(assister.name)+'</span>':''))+'</div>';
        }).join('');
        return rows||'<div class="small muted" style="margin-top:5px">Aucun buteur</div>';

      };
      const rated=publicPlayerRatingsEnabled&&(!window.SWERatingV2?.v2(m)||m.status==='finished')?matchAssignments.filter(a=>a.match_id===m.id&&a.team_id).map(a=>{
        const pl=pmap.get(a.player_id),rr=ratingForMatchPlayer(m,a.player_id,a.team_id,goals);
        return rr&&pl?{name:pl.name,r:rr.rating,team:a.team_id}:null;
      }).filter(Boolean):[];
      const best=rated.length?Math.max(...rated.map(x=>x.r)):null;
      const noteCol=(teamId)=>{
        const rows=rated.filter(x=>String(x.team)===String(teamId)).sort((a,b)=>b.r-a.r||a.name.localeCompare(b.name));
        return rows.map(n=>'<div class="small" style="padding:4px 0">'+(n.r===best?'⭐ ':'')+esc(n.name)+' <b>'+n.r.toFixed(1)+'/10</b></div>').join('')||'<div class="small muted">Aucune note</div>';
      };
      const notesHtml=publicPlayerRatingsEnabled?'<div class="notes-columns" style="margin-top:10px">'+
        '<div class="player notes-column" style="margin:0"><b>'+esc(tmap.get(m.home_team_id)?.name||'?')+'</b>'+noteCol(m.home_team_id)+'</div>'+
        '<div class="player notes-column" style="margin:0"><b>'+esc(tmap.get(m.away_team_id)?.name||'?')+'</b>'+noteCol(m.away_team_id)+'</div>'+
        '</div>':'';
      return '<div class="player"><div class="muted">Match '+(i+1)+(m.pitch?' • '+esc(m.pitch):'')+'</div>'+
        '<div class="history-scoreline" style="margin-top:6px">'+
          historyTeamName116(m,'home',tmap.get(m.home_team_id)?.name)+
          '<div class="score">'+m.home_score+' - '+m.away_score+'</div>'+
          historyTeamName116(m,'away',tmap.get(m.away_team_id)?.name)+
          '<div class="history-goals home">'+goalBlock(m.home_team_id)+'</div>'+
          '<div class="history-goals away">'+goalBlock(m.away_team_id)+'</div>'+
        '</div>'+(publicPlayerRatingsEnabled?(window.SWERatingV2?.cleanSheetHtml(m,matchAssignments,players,lteams)||''):'')+notesHtml+'</div>';
    }).join('')||'<p class="muted">Aucun résultat.</p>';
  } else {
    $('#publicTeamRanking').innerHTML='<p class="muted">Aucun tournoi disponible.</p>';
    $('#publicTournamentScorers').innerHTML='<p class="muted">Aucun tournoi disponible.</p>'; $('#publicTournamentAssists').innerHTML='<p class="muted">Aucun tournoi disponible.</p>'; if($('#publicTournamentTopPlayers'))$('#publicTournamentTopPlayers').innerHTML='<p class="muted">Aucune note disponible.</p>';
    $('#publicTeams').innerHTML='<p class="muted">Aucune équipe.</p>';
    $('#publicResults').innerHTML='<p class="muted">Aucun résultat.</p>';
  }
  function historyRow(t){
    const row=document.createElement('div');row.className='player row';
    const name=t.name||(t.format==='fast_conquest'?'Fast Conquête du '+String(t.tournament_date||'').split('-').reverse().join('.'):'Tournoi du '+(t.tournament_date||''));
    row.innerHTML='<span style="flex:1"><b>'+esc(name)+'</b><div class="muted">'+esc(t.tournament_date||'')+' • Terminé</div></span>';
    const link=document.createElement('a');link.textContent='Voir les résultats';link.className='primary';
    link.href=publicHistoryUrl(token,t.id);row.append(link);return row;
  }
  function renderRegistrationHistory(allTours,allSeasons){
    const history=$('#publicHistory'),button=$('#toggleLastTournamentPublic');
    if(!history||!button)return;
    const registration=allTours.find(t=>t.id===regTour.id)||regTour;
    const groups=registrationHistoryGroups(allTours,allSeasons,registration);
    const recent=groups[0].tournaments[0];
    const signature=JSON.stringify([token,registration.id,groups.map(g=>[g.key,g.title,g.tournaments.map(t=>[t.id,t.name,t.tournament_date,t.format])])]);
    if(history.sweHistorySignature===signature)return;
    history.sweHistorySignature=signature;
    button.disabled=!recent;
    button.textContent='Voir les derniers résultats →';
    button.removeAttribute('aria-expanded');
    button.onclick=recent?()=>{location.href=publicHistoryUrl(token,recent.id);}:null;
    button.closest('.card')?.classList.toggle('sp-last-unavailable',!recent);
    const caption=$('#publicLastTournamentCaption');
    if(caption)caption.textContent=recent?'Retrouve les résultats du dernier tournoi terminé de la saison.':'Les résultats seront disponibles après le premier tournoi de la saison.';
    const expanded=new Set([...history.querySelectorAll('details[open]')].map(el=>el.dataset.season));
    history.replaceChildren(...groups.map(group=>{
      const details=document.createElement('details');details.className='sp-card sp-history';
      details.dataset.season=group.key||'unassigned';details.open=expanded.has(details.dataset.season);
      const summary=document.createElement('summary');summary.textContent=group.title;details.append(summary);
      for(const tournament of group.tournaments)details.append(historyRow(tournament));
      if(!group.tournaments.length){
        const empty=document.createElement('p');empty.className='muted';empty.textContent='Aucun tournoi terminé dans cette saison.';details.append(empty);
      }
      return details;
    }));
  }
  const lastDetails=$('#publicLastTournamentDetails');
  const toggleLast=$('#toggleLastTournamentPublic');
  const pubHist=$('#publicHistory');
  if(regTour&&regTour.format!=='league'){
    renderRegistrationHistory(tournaments,seasons);
  }else{
    if(toggleLast&&lastDetails){
      toggleLast.disabled=!latest;toggleLast.setAttribute('aria-expanded','false');
      toggleLast.textContent=latest?'Développer les derniers résultats':'Aucun résultat';
      toggleLast.onclick=()=>{
        const opening=lastDetails.classList.contains('hidden');
        lastDetails.classList.toggle('hidden',!opening);
        toggleLast.textContent=opening?'Réduire les derniers résultats':'Développer les derniers résultats';
        toggleLast.setAttribute('aria-expanded',String(opening));
      };
    }
    pubHist.closest('.card')?.classList.toggle('hidden',regTour?.format==='league');
    pubHist.replaceChildren(...finishedHistory.map(historyRow));
    if(!finishedHistory.length)pubHist.innerHTML='<p class="muted">Aucun tournoi terminé dans cette saison.</p>';
  }
  if(regTour&&regTour.format!=='league'&&window.SWERegistrationPresentation){
    registrationPresentation=window.SWERegistrationPresentation.mount({token,paymentBadge:publicRegistrationPaidBadge,appUrl:APP_URL,setEntryMode:setPublicEntryMode,loadRating:async playerId=>{const {data,error}=await sb.rpc('get_public_registration_player_rating',{p_token:token,p_tournament_id:regTour.id,p_player_id:playerId});if(error)throw error;return data;},loadRules:async()=>{const {data,error}=await sb.rpc('get_public_tournament_king_rules',{p_token:token,p_tournament_id:regTour.id});if(error)throw error;return data;},standings:tournamentStandings,rateMatch:(...args)=>ratingForMatchPlayer(...args),data:()=>({tournament:regTour,tournaments,seasons,players,registrations,teams,teamPlayers,teamInvitations,matches,goals,matchAssignments,ratingGroupName,coorganizers:registrationCoorganizers,isCoorganizer:registrationIsCoorganizer,isAdmin:registrationIsAdmin,personalInstruction:registrationPersonalInstruction,ratingWindows:registrationRatingWindows,pitches:S.sportsPitches,groupLevels:tournamentGroupLevels})});
    if((testing||liveSheet)&&typeof styleFriday48==="function")styleFriday48(testing?sb:liveSheet,()=>bootState.refresh(),!testing);
    if(location.hash==='#publicPlayerSelect')requestAnimationFrame(()=>$('#publicPlayerSelect')?.scrollIntoView({block:'center'}));
    refreshSeasonRankings();
    updateTournamentCountdowns();
    loadPresentationMetadata().catch(()=>{});
  }
}
authState();
document.addEventListener('click',e=>{const t=e.target?.closest?.('.tab[data-view="cooler"]');if(t)setTimeout(loadThirdHalfFunds,0);});
