(()=>{
'use strict';
// Visual sandbox only: no Supabase client, requests, credentials or production writes.
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tournamentStages=[['open','Inscriptions ouvertes'],['closed','Inscriptions closes'],['review','Équipes en validation'],['ready','Équipes validées'],['live','Premier match commencé'],['finished','Tournoi terminé · notation ouverte'],['expired','Notation clôturée après 48 h']];
const simpleStages=[['open','Inscriptions ouvertes'],['full','Match complet · liste d’attente'],['closed','Inscriptions closes · coup d’envoi'],['finished','Match terminé · bilan'],['expired','SWÉ expiré · effectif incomplet']];
const stages=type=>type==='simple'?simpleStages:tournamentStages;
const simpleAccess={auto:'Accès libre',manual:'Sur demande',link:'Privé par lien',private:'Sur invitation'};
function joinStatus({access,invited,full}){return access==='private'&&!invited?'blocked':access==='manual'&&!invited?'requested':full?'waiting':'confirmed'}
function kingRules(format){return format==='swe_crown'?'Victoire sur Carrefour : 3 points au premier match, 4 ensuite. En cas de nul sur Carrefour, les deux équipes quittent le terrain. Le défi revient aux équipes prioritaires selon les buts marqués et les rencontres inédites.':'Carrefour : victoire à 3 points au premier match, puis 4 points. Aucun nul au premier match : tirs au but avec 3 tireurs. Dès le deuxième match, en cas de nul, le Roi conserve son terrain.'}
if(typeof module==='object'&&module.exports){module.exports={stages,joinStatus,kingRules};return}

const labels={open:'Inscriptions ouvertes',closed:'Inscriptions closes',review:'Équipes en validation',ready:'Équipes validées',live:'Le tournoi a commencé',finished:'Tournoi terminé',expired:'Bilan terminé'};
const formats={king_of_pitch:'Roi du terrain',classic:'Tournoi classique',swe_crown:'La Couronne du SWÉ',conquest:'Conquête',fast_conquest:'Fast Conquête'};
const money=n=>Number(n).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
const dateLabel=s=>{const d=new Date(s+'T12:00:00');return Number.isNaN(d.getTime())?'Date à préciser':d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})};
let eventType='tournament',simpleRole='member',simpleGuestStatus='',config={},phase='open',mode='solo',selected='',codeValid=false,score=0,dialogMode='',notice='',members=[],teamGuestCount=1;
const guestChoices=new Map(),guestDone=new Set(),guestLists=new Map(),personalActions=new Map(),paymentChoices=new Map(),coolerChoices=new Map();
let formValues={},openDetails=new Set();
const person=id=>members.find(p=>p.id===id),registered=()=>members.filter(p=>p.registered),liveStarted=()=>['live','finished','expired'].includes(phase);
function readConfig(){
 const f=$('previewConfig').elements,get=n=>f.namedItem(n).value.trim(),num=(n,min,max)=>Math.max(min,Math.min(max,Number(get(n))||0)),yes=n=>f.namedItem(n).checked;
 return {access:get('access'),payment:get('payment'),title:get('title')||(eventType==='simple'?'SWÉ simple':'Tournoi SWÉ'),venue:get('venue'),date:get('date'),time:get('time'),format:get('format'),teamSize:num('teamSize',2,6),count:num('count',0,60),capacity:num('capacity',2,60),fee:num('fee',0,999),duration:num('duration',1,120),deadline:get('deadline'),reservation:get('reservation'),general:get('general'),observe:yes('observe'),evening:yes('evening'),rating:yes('rating'),redraw:yes('redraw'),history:yes('history'),thirdHalf:yes('thirdHalf'),views:yes('views')};
}
function generate(){
 config=readConfig();config.count=Math.min(config.count,config.capacity);
 guestChoices.clear();guestDone.clear();guestLists.clear();personalActions.clear();paymentChoices.clear();coolerChoices.clear();simpleRole='member';simpleGuestStatus='';
 members=Array.from({length:Math.max(18,config.count+4)},(_,i)=>({id:'demo-'+(i+1),name:i===0?'Alex':i===1?'Sam':'Joueur test '+String(i+1).padStart(2,'0'),co:i<2,registered:i<config.count,status:i<config.count?'confirmed':''}));
 selected='';mode='solo';codeValid=false;score=0;notice='';formValues={};openDetails=new Set();teamGuestCount=1;
 render(false);$('configFeedback').textContent='Prévisualisation générée avec '+config.count+' inscrits fictifs. Aucun événement réel ne sera modifié.';
}
function preserveForm(){
 $('previewPage').querySelectorAll('input[id],select[id]').forEach(e=>{if(e.id==='pvPlayer'||e.id==='pvSimpleRole')return;formValues[e.id]=e.type==='checkbox'||e.type==='radio'?e.checked:e.value});
 $('previewPage').querySelectorAll('details[id]').forEach(d=>{if(d.open)openDetails.add(d.id);else openDetails.delete(d.id)});
}
function restoreForm(){
 for(const [id,value] of Object.entries(formValues)){const e=$(id);if(!e)continue;if(e.type==='checkbox'||e.type==='radio')e.checked=value;else e.value=value}
 $('previewPage').querySelectorAll('details[id]').forEach(d=>d.open=openDetails.has(d.id));
 if($('pvGuestPhoneWrap'))$('pvGuestPhoneWrap').hidden=!$('pvGuestMember')?.checked;
}
function details(id,title,body){return '<details class="pv-disclosure" id="'+id+'"><summary>'+title+'</summary><div class="pv-disclosure-content">'+body+'</div></details>'}
function button(action,text,cls=''){return '<button type="button" class="pv-button '+cls+'" data-action="'+action+'">'+text+'</button>'}
function options(value=''){return '<option value="">Choisis ton nom</option>'+members.map(p=>'<option value="'+p.id+'"'+(p.id===value?' selected':'')+'>'+esc(p.name)+(p.co?' · Co-gestionnaire':'')+'</option>').join('')}
function progress(){const active=phase==='open'?0:['closed','review','ready'].includes(phase)?1:phase==='live'?2:3;return '<nav class="pv-progress" aria-label="Progression du tournoi">'+['Inscriptions','Équipes','Matchs en direct','Résultats'].map((s,i)=>'<span class="'+(i<active?'done':i===active?'current':'')+'"'+(i===active?' aria-current="step"':'')+'><i>'+(i<active?'✓':i+1)+'</i>'+s+'</span>').join('')+'</nav>'}
function rules(){
 const common='<li>'+config.teamSize+' joueurs par équipe · matchs de '+config.duration+' minutes.</li><li>Les remplacements sont gérés par les organisateurs.</li>';
 let body=['king_of_pitch','swe_crown'].includes(config.format)?'<li>'+kingRules(config.format)+'</li><li>Carrefour · Terres du Roi ; Mercedes · Conquérants ; Boulogne · Terres des Bannis.</li><li>Le match s’arrête à 2 buts d’écart uniquement avec un nombre impair d’équipes.</li>':'<li>Rencontres et rotations selon le format sélectionné.</li><li>Victoire : 3 points, nul : 1 point, défaite : 0 point.</li>';
 return details('pvRules','Règles · '+esc(formats[config.format]),'<ul>'+common+body+'</ul><p>Règles du format sélectionné · exemple de configuration.</p>');
}
function missions(){
 if(!person(selected)?.co)return '';
 const items=[];if(config.observe)items.push('Surveillez les nouveaux joueurs pour leur donner une note.');
 if(config.evening)items.push(phase==='open'||phase==='closed'?'Ton avis sera demandé dans la soirée pour valider la composition des équipes.':phase==='review'?'Ton avis est demandé sur la composition proposée. La validation finale revient à l’administrateur.':'La composition a été validée par l’administrateur.');
 if(config.rating)items.push(phase==='expired'?'La période de notation de 48 h est terminée.':phase==='finished'?'Pense à te connecter pour noter les joueurs. Le lien est valable 48 h après la clôture officielle du tournoi.':'Pense à te connecter pour noter les joueurs à la fin du tournoi. Le lien sera valable 48 h après sa clôture officielle.');
 if(config.redraw&&['open','closed','review'].includes(phase))items.push('Tu disposeras d’une proposition de nouveau tirage. L’administrateur décidera de la composition finale.');
 if(!items.length)return '';
 let actions='';if(config.evening||config.redraw)actions+=button('draw','Suivre le tirage','light');if(config.rating&&phase==='finished')actions+=button('rate','Me connecter pour noter');
 return '<section class="pv-mission" id="pvMissions"><div class="pv-section-tag">CO-GESTIONNAIRE</div><h3>'+esc(person(selected).name)+', tes missions</h3><ul>'+items.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul>'+(actions?'<div class="pv-form-actions">'+actions+'</div>':'')+'<p>En production, la connexion et les droits du compte seront vérifiés pour accéder au tirage et à la notation.</p></section>';
}
function attendees(){return registered().concat([...guestLists.values()].flat().filter(g=>g.status==='confirmed').map((g,i)=>({id:'guest-'+i,name:g.name,guest:true})));}
function peopleCard(){
 const list=attendees();if(!list.length)return '';
 const starters=Math.floor(list.length/config.teamSize)*config.teamSize;
 return '<section class="pv-card" id="pvRegistrants"><div class="pv-section-tag">LE GROUPE PREND FORME</div><h2>Les inscrits <small class="pv-muted">'+list.length+'</small></h2><p>Les joueurs du scénario de test.</p><div class="pv-people">'+list.map((p,i)=>'<div class="pv-person"><span class="pv-avatar">'+String(i+1).padStart(2,'0')+'</span><div><b>'+esc(p.name)+'</b><small>'+(p.co?'Co-gestionnaire':p.guest?'Invité':i>=starters?'Remplaçant':'Inscription confirmée')+'</small></div></div>').join('')+'</div>'+((list.length%config.teamSize)?'<div class="pv-wait">'+(list.length%config.teamSize)+' remplaçant(s) pour compléter une prochaine équipe. Les statuts affichés ici sont simulés.</div>':'')+'</section>';
}
function guestForm(){
 const list=guestLists.get(selected)||[];
 return '<div class="pv-flow-box" id="pvGuests"><h3>Mes invités personnels</h3>'+list.map((g,i)=>'<div class="pv-guest-row"><span><b>'+esc(g.name)+'</b><small> Niveau '+esc(g.level)+' · '+(g.status==='waiting'?'Liste d’attente':'Inscrit')+'</small></span><button type="button" class="pv-button secondary" data-action="remove-guest:'+i+'">Retirer</button></div>').join('')+'<label class="pv-field">Nom de l’invité<input id="pvGuestName" maxlength="60" placeholder="Prénom / nom"></label><label class="pv-field">Niveau estimé de l’invité<select id="pvGuestLevel"><option value="">Choisir son niveau</option>'+Array.from({length:10},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+'/10</option>').join('')+'</select></label><label class="pv-check"><input id="pvGuestMember" type="checkbox">Ajouter cet invité comme membre du groupe</label><div id="pvGuestPhoneWrap" hidden><label class="pv-field">Mobile fictif<input id="pvGuestPhone" type="tel" inputmode="tel" maxlength="25"></label></div>'+button('guest','＋ Ajouter mon invité','secondary')+button('guests-done','J’ai terminé d’ajouter mes invités →')+'</div>';
}
function flowStep(n,title,body,complete=false){return '<section class="pv-step '+(complete?'complete':'')+'"><header><span>'+ (complete?'✓':n)+'</span><h3>'+title+'</h3></header>'+body+'</section>'}
function profile(p){return '<section class="pv-profile"><div><small>MON PROFIL JOUEUR</small><h3>'+esc(p.name)+'</h3></div><div class="pv-profile-stats"><span>Note groupe <b>6,5/10</b></span><span>Note en match <b>7,2/10</b></span><span>Participations <b>12</b></span></div></section>'}
function payment(){return config.fee>0?'<div class="pv-flow-box"><b>Participation : '+money(config.fee)+'</b><label class="pv-check"><input type="radio" name="pvPay" id="pvPayOnsite" value="onsite" checked> Régler sur place</label>'+(config.payment==='online'?'<label class="pv-check"><input type="radio" name="pvPay" id="pvPayOnline" value="online"> Payer en ligne (simulation)</label>':'')+'</div>':'<p class="pv-status">Participation gratuite.</p>'}
function cooler(){
 const c=coolerChoices.get(selected||'visitor')||'';
 return '<div class="pv-flow-box"><h3>🧊 La 3e mi-temps</h3><div class="pv-form-actions">'+button('cooler-money','Participation financière',c==='money'?'':'secondary')+button('cooler-item','Apporter quelque chose',c==='item'?'':'secondary')+button('cooler-none','Je ne contribue pas',c==='none'?'':'secondary')+'</div>'+(c==='money'?'<label class="pv-field">Montant<select id="pvPledge"><option value="1.5">1,50 €</option><option value="3">3 €</option><option value="5">5 €</option><option value="10">10 €</option></select></label>'+button('cooler-save','Valider ma contribution'):c==='item'?'<label class="pv-field">Mon apport<input id="pvCoolerItem" maxlength="80" placeholder="Boissons, biscuits…"></label>'+button('cooler-save','Valider mon apport'):'')+'</div>'
}
function withdrawal(){return '<div class="pv-flow-box"><label class="pv-field">Motif de désinscription<input id="pvWithdrawReason" maxlength="150" placeholder="Indique la raison" required></label><p class="pv-muted">Si l’événement est complet et que ton retrait intervient moins de 2 h avant le début, une pénalité peut s’appliquer.</p>'+button('confirm-leave','Confirmer ma désinscription','danger')+button('cancel-edit','Annuler','secondary')+'</div>'}
function teamForm(){
 const colors=[['Noir','#111827'],['Bleu','#2563eb'],['Blanc','#f8fafc'],['Rouge','#dc2626'],['Vert','#16a34a'],['Jaune','#eab308'],['Orange','#f97316'],['Violet','#7c3aed'],['Rose','#ec4899'],['Marron','#78350f'],['Gris','#64748b']];
 return '<div class="pv-form"><label class="pv-field">Code équipe personnel (6 chiffres)<input id="pvTeamCode" inputmode="numeric" maxlength="6" placeholder="Code communiqué par l’administrateur"></label>'+button('code','Valider le code','secondary')+(codeValid?'<label class="pv-field">Créateur de l’équipe<select id="pvTeamCreator">'+options(formValues.pvTeamCreator)+'</select></label><label class="pv-field">Nom de l’équipe<input id="pvTeamName" maxlength="30" placeholder="Ex. Les Lions"></label><label class="pv-field">Couleur des maillots</label><div class="pv-colors">'+colors.map(([n,c],i)=>'<label><input type="radio" name="pvColor" id="pvColor'+i+'" value="'+c+'"><i style="--shirt:'+c+'"></i>'+n+'</label>').join('')+'</div>'+details('pvTeamMembers','Composer mon groupe','<p>'+config.teamSize+' joueurs maximum, créateur compris. Les membres pourront accepter ou refuser leur proposition d’équipe.</p><div class="pv-listcheck">'+registered().map(p=>'<label class="pv-check"><input type="checkbox" id="pvMate-'+p.id+'">'+esc(p.name)+'</label>').join('')+'</div><h3>Invités hors groupe</h3>'+Array.from({length:teamGuestCount},(_,i)=>'<label class="pv-field">Invité '+(i+1)+'<input id="pvTeamGuest'+i+'" maxlength="60" placeholder="Nom de l’invité"></label>').join('')+button('team-guest','＋ Ajouter un invité','secondary'))+button('team','Valider mon équipe'):'')+'</div>';
}
function registrationCard(){
 const open=phase==='open',p=person(selected),confirmed=p?.registered,waiting=p?.status==='waiting',done=guestDone.has(selected),choice=guestChoices.get(selected),action=personalActions.get(selected),assigned=confirmed&&['ready','live','finished','expired'].includes(phase)&&attendees().indexOf(p)<Math.floor(attendees().length/config.teamSize)*config.teamSize;
 let body='<label class="pv-field">Ton nom<select id="pvPlayer">'+options(selected)+'</select></label>';
 if(p) body+=profile(p);
 if(open){
  let guestControls=p&&!confirmed&&!waiting?'<div class="pv-form-actions">'+button('guest-yes','Oui, j’ai des invités',choice===true?'':'secondary')+button('guest-no','Non, je viens seul',choice===false?'':'secondary')+'</div>'+(choice===true&&!done?guestForm():done?'<p class="pv-status">✓ '+(guestLists.get(selected)?.length||0)+' invité(s) personnel(s) '+button('edit-guests','Modifier','secondary')+'</p>':''):'';
  body=flowStep(1,'Viens-tu seul ou avec des invités ?',body+guestControls,!!(confirmed||waiting||done));
  if(p&&(done||confirmed||waiting))body+=flowStep(2,'Participes-tu au tournoi ?',confirmed?'<p class="pv-status">✓ Inscription confirmée · '+(paymentChoices.get(selected)||'À régler sur place')+'</p>':waiting?'<p class="pv-wait">Liste d’attente · ta place n’est pas encore confirmée.</p>':payment()+'<div class="pv-form-actions">'+button('join','✓ Je participe')+button('not-coming','Je ne participe pas','secondary')+'</div>',!!confirmed);
  if(p&&(confirmed||waiting)){
   const available=assigned?'': 'disabled aria-disabled="true"';
   body+=flowStep(3,'Que veux-tu modifier ?','<div class="pv-action-grid">'+button('edit-guests','👥 Gérer mes invités personnels','secondary')+(config.thirdHalf?button('edit-cooler','🧊 Gérer ma 3e mitan','secondary'):'')+'<button type="button" class="pv-button secondary" data-action="roster" '+available+'>👕 Voir ma compo d’équipe</button>'+button('leave','Je me désinscris','danger')+'</div>'+(!assigned?'<p class="pv-muted">Ta composition sera disponible après publication des équipes.</p>':'')+(action==='guests'?guestForm():action==='withdraw'?withdrawal():''));
   if(action==='cooler'&&config.thirdHalf)body+=flowStep(4,'La 3e mi-temps',cooler());
  }
  body+='<div class="pv-team-entry">'+button('team-mode',mode==='team'?'Fermer le formulaire équipe':'Je viens avec une équipe déjà formée','secondary')+(mode==='team'?teamForm():'')+'</div>';
 }else{
  if(p)body+='<p class="pv-status">'+(confirmed?'✓ Ton inscription est confirmée.':waiting?'Tu es sur liste d’attente.':'Tu ne participes pas à ce scénario.')+'</p>'+(confirmed?'<div class="pv-action-grid"><button type="button" class="pv-button secondary" data-action="roster" '+(assigned?'':'disabled')+'>👕 Voir ma compo d’équipe</button>'+(phase==='closed'?button('leave','Je me désinscris','danger'):'')+'</div>':'')+(action==='withdraw'?withdrawal():'');
 }
 return '<section class="pv-card" id="pvRegistration"><h2>'+(open?'Inscription au tournoi':'Mon espace tournoi')+'</h2><p>'+(open?'Seul, avec des invités ou en équipe.':'Les inscriptions sont closes.')+'</p><div class="pv-flow">'+body+'</div><div id="pvMissionHost">'+missions()+'</div>'+(notice?'<p class="pv-status" role="status">'+esc(notice)+'</p>':'')+'</section>';
}
function teamsCard(){
 const list=attendees(),n=Math.floor(list.length/config.teamSize);if(!['ready','live','finished','expired'].includes(phase)||n<2)return '';
 return '<section class="pv-card" id="pvTeams"><div class="pv-section-tag">COMPOSITION OFFICIELLE · EXEMPLE</div><h2>Les équipes</h2><div class="pv-teams">'+Array.from({length:n},(_,i)=>'<article class="pv-team" style="--shirt:'+(['#274b78','#b18450','#4d836d','#8463a0'][i%4])+'"><h3>Équipe '+(i+1)+'</h3>'+list.slice(i*config.teamSize,(i+1)*config.teamSize).map(p=>'<p>'+esc(p.name)+'</p>').join('')+'</article>').join('')+'</div></section>';
}
function phaseCard(){
 if(phase==='open')return '';
 if(phase==='closed'||phase==='review')return '<section class="pv-card"><div class="pv-section-tag">PROCHAINE ÉTAPE</div><h2>'+(phase==='closed'?'Place à la préparation.':'Le tirage se prépare en équipe.')+'</h2><p>'+(phase==='closed'?'Les inscriptions sont terminées. Les organisateurs préparent les compositions.':'La composition proposée attend les avis des co-gestionnaires autorisés et la décision finale de l’administrateur.')+'</p><span class="pv-rights">Les équipes seront affichées après validation.</span></section>';
 if(phase==='ready')return '<section class="pv-card"><div class="pv-section-tag">TOUT EST PRÊT</div><h2>On se retrouve sur le terrain.</h2><p>Les équipes sont validées. Le lien du direct apparaîtra dès le début du premier match.</p></section>';
 return '<section class="pv-card pv-live" id="pvLiveLink"><div><div class="pv-section-tag"><span class="pv-live-dot"></span>'+(phase==='live'?'LE TERRAIN EN DIRECT':'LE BILAN DU TOURNOI')+'</div><h2>'+(phase==='live'?'Ne manque aucun but.':'Tous les résultats, au même endroit.')+'</h2><p>'+(phase==='live'?'Premier match commencé · Équipe 1 '+score+' – 0 Équipe 2':'Scores, classement et performances du tournoi.')+'</p></div><a href="#previewLive" data-action="live">'+(phase==='live'?'Suivre le direct ↗':'Voir les résultats ↗')+'</a></section>';
}
function occupancy(){return attendees().length+(eventType==='simple'&&simpleGuestStatus==='confirmed'?1:0)}
function simpleStatus(){return simpleRole==='visitor'?simpleGuestStatus:(person(selected)?.status||'')}
function simpleRender(){
 const total=phase==='full'?config.capacity:occupancy(),full=total>=config.capacity,open=['open','full'].includes(phase),status=simpleStatus(),p=person(selected),invited=simpleRole==='invited',access=config.access;
 const state=phase==='full'?'Match complet':phase==='closed'?'Inscriptions closes':phase==='finished'?'Match terminé':phase==='expired'?'SWÉ expiré':'Inscriptions ouvertes';
 let info='<div class="pv-card" id="pvSimpleInfo"><h2>Le match</h2><div class="pv-count"><strong>'+total+' <small>/ '+config.capacity+'</small></strong><span>'+Math.max(0,config.capacity-total)+' place(s) restante(s)</span></div><div class="pv-meter" style="--progress:'+Math.min(100,total/config.capacity*100)+'%"><i></i></div><div class="pv-split"><span>Lieu</span><b>'+esc(config.venue)+'</b></div><div class="pv-split"><span>Durée</span><b>'+config.duration+' min</b></div><div class="pv-split"><span>Participation</span><b>'+money(config.fee)+'</b></div>'+details('pvSimplePlayers','Voir les joueurs inscrits',registered().map(p=>'<p>'+esc(p.name)+'</p>').join('')+(phase==='full'&&total>registered().length?'<p>'+ (total-registered().length)+' autres joueurs fictifs</p>':''))+(config.payment==='online'&&config.fee>0?'<p class="pv-muted">Le paiement ne réserve pas de place.</p>'+button('simple-payment','Payer en ligne (test)','secondary'):'')+'</div>';
 let join='';
 if(open){
  const accessDenied=(access==='private'&&!invited&&!status);
  let title=status==='confirmed'?'Ta place est réservée':status==='waiting'?'Liste d’attente':status==='requested'?'Demande envoyée':full?'Match complet · liste d’attente':access==='manual'?'Sur demande':'Tu joues avec nous ?';
  join='<section class="pv-card" id="pvSimpleJoin"><h2>'+title+'</h2><label class="pv-field">Profil simulé<select id="pvSimpleRole"><option value="member" '+(simpleRole==='member'?'selected':'')+'>Membre connecté</option><option value="invited" '+(invited?'selected':'')+'>Membre invité</option><option value="visitor" '+(simpleRole==='visitor'?'selected':'')+'>Visiteur / invité extérieur</option></select></label>'+(simpleRole==='visitor'?'<label class="pv-field">Nom / pseudo<input id="pvSimpleGuest" maxlength="60" placeholder="Nom fictif"></label>':'<label class="pv-field">Ton profil<select id="pvPlayer">'+options(selected)+'</select></label>')+
  (status==='confirmed'?'<p class="pv-status">✓ Ta présence est confirmée.</p>':status==='waiting'?'<p class="pv-wait">Position 1 · Tu seras prévenu si une place se libère.</p>':status==='requested'?'<p class="pv-wait">Ta demande est en attente de validation par l’organisateur.</p>':accessDenied?'<p class="pv-wait">Ce SWÉ est privé et réservé aux membres invités.</p>':(access==='manual'&&!invited?'<p>L’organisateur doit valider ta demande.</p>':'')+button('simple-join',invited?'Accepter l’invitation':access==='manual'?'Demander une place':full?'Rejoindre la liste d’attente':'Je participe →')+(invited?button('simple-decline','Refuser l’invitation','secondary'):''))+
  (status?'<div class="pv-form-actions">'+button('leave',status==='confirmed'?'Je me désinscris':'Retirer ma demande','danger')+'</div>':'')+(personalActions.get(selected||'visitor')==='withdraw'?withdrawal():'')+(status==='confirmed'&&config.thirdHalf?cooler():'')+(notice?'<p class="pv-status" role="status">'+esc(notice)+'</p>':'')+'</section>';
 }else join='<section class="pv-card" id="pvSimpleJoin"><h2>'+state+'</h2><p>'+(phase==='expired'?'Effectif incomplet : le match n’a pas eu lieu.':phase==='closed'?'Le coup d’envoi est passé. Les inscriptions sont fermées.':'Le match est terminé.')+'</p>'+(phase==='finished'?'<div class="pv-result"><b>Équipe A</b><strong>4 – 2</strong><b>Équipe B</b></div>'+button('simple-rate','Noter mon match →'):'')+'</section>';
 $('previewPage').innerHTML='<div class="pv-simple"><header class="pv-simple-hero"><span class="pv-state"><i></i>'+state+'</span><div class="pv-eyebrow">⚽ SWÉ SIMPLE · '+esc(simpleAccess[access])+' · '+config.capacity+' joueurs</div><h1>'+esc(config.title)+'</h1><p>'+esc(dateLabel(config.date))+' · '+esc(config.time)+' · '+esc(config.venue)+'</p><p>Organisé par Alex · exemple</p></header><div class="pv-simple-body">'+(open?info:'')+join+(open&&config.general?'<section class="pv-card pv-note"><h2>Consignes</h2><p>'+esc(config.general)+'</p></section>':'')+'</div></div>';
 restoreForm();
}
function render(preserve=true){
 if(preserve)preserveForm();if(eventType==='simple'){simpleRender();return}const total=occupancy(),remaining=Math.max(0,config.capacity-total),teamCount=Math.floor(total/config.teamSize);
 const fields=[['Date',dateLabel(config.date)],['Rendez-vous',config.time],['Lieu',config.venue],['Participation',config.fee>0?money(config.fee):'Gratuit']].filter(([,v])=>v);
 $('previewPage').innerHTML='<div class="pv-topline"><div class="pv-logo">SWÉ<span>TOURNAMENT</span></div><small>LE FOOT. LE GROUPE. LE RENDEZ-VOUS.</small></div><header class="pv-hero"><div class="pv-pitch" aria-hidden="true"></div><span class="pv-state '+(phase==='live'?'live':'')+'"><i></i>'+labels[phase]+'</span><div class="pv-eyebrow">'+esc(formats[config.format])+' · '+config.teamSize+' contre '+config.teamSize+'</div><h1>'+esc(config.title)+'</h1><p>Un terrain. Des équipes. Un moment à partager.</p><div class="pv-meta">'+fields.map(([k,v])=>'<span><b>'+k+'</b>'+esc(v)+'</span>').join('')+'</div></header>'+progress()+'<div class="pv-body"><div class="pv-main">'+phaseCard()+registrationCard()+teamsCard()+peopleCard()+'</div><aside class="pv-aside"><section class="pv-card"><div class="pv-section-tag">'+(phase==='open'?'REJOINS LE GROUPE':'LES PARTICIPANTS')+'</div><div class="pv-count"><strong>'+total+' <small>/ '+config.capacity+'</small></strong><span>'+(phase==='open'?remaining+' places restantes':'inscrits')+'</span></div><div class="pv-meter" aria-label="'+total+' inscrits sur '+config.capacity+'" style="--progress:'+Math.min(100,100*total/config.capacity)+'%"><i></i></div><p class="pv-muted">'+(teamCount>=2?teamCount+' équipes complètes'+(total%config.teamSize?' · '+(total%config.teamSize)+' remplaçants':''):'Les équipes se formeront au fil des inscriptions.')+'</p>'+(phase==='open'&&config.deadline?'<div class="pv-split"><span>Fin des inscriptions</span><b>'+esc(new Date(config.deadline).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}))+'</b></div>':'')+'<div class="pv-split"><span>Format</span><b>'+esc(formats[config.format])+'</b></div><div class="pv-split"><span>Durée des matchs</span><b>'+config.duration+' min</b></div>'+(config.reservation?'<div class="pv-split"><span>Réservation</span><b>'+esc(config.reservation)+'</b></div>':'')+'</section>'+(config.general.trim()?'<section class="pv-card pv-note" id="pvGeneralInstructions"><div class="pv-section-tag">UN MOT DE L’ADMINISTRATEUR</div><h2>Avant de venir.</h2><p>'+esc(config.general.trim())+'</p></section>':'')+rules()+(config.history?details('pvHistory','Le précédent tournoi','<p>Exemple de résultats précédents.</p><div class="pv-result"><b>Les Bleus</b><strong>2 – 1</strong><b>Les Blancs</b></div>'+button('history','Consulter l’historique','secondary')):'')+'</aside></div><footer class="pv-foot"><strong>SWÉ TOURNAMENT</strong><p>Le football se partage.</p>'+(config.views?'<span>42 vues · compteur de démonstration</span>':'')+'</footer>';
 restoreForm();
}
function showDialog(kind){
 dialogMode=kind;let body='';
 if(kind==='live')body='<div class="pv-eyebrow">'+(phase==='live'?'DIRECT SIMULÉ':'RÉSULTAT SIMULÉ')+'</div><h2>'+esc(config.title)+'</h2><div class="pv-result"><b>Équipe 1</b><strong>'+score+' – 0</strong><b>Équipe 2</b></div>'+(phase==='live'?button('goal','Simuler un but'):'<p>Le tournoi est terminé.</p>')+'<p class="pv-muted">Cette fenêtre illustre le lien du direct. Aucun match réel n’est modifié.</p>';
 else if(kind==='draw')body='<div class="pv-eyebrow">ESPACE CO-GESTIONNAIRE · DÉMONSTRATION</div><h2>Suivi du tirage</h2><p>'+(['open','closed'].includes(phase)?'Ton avis sera demandé dans la soirée pour valider la composition des équipes.':phase==='review'?'La proposition est en cours de validation.':'La composition a été validée.')+'</p>'+(phase==='review'?button('vote','Donner mon avis','secondary')+(config.redraw?button('redraw','Proposer un nouveau tirage','light'):''):'')+'<p>La décision finale revient à l’administrateur. Les actions affichées ici sont des simulations.</p>';
 else if(kind==='rate'){const end=new Date(config.date+'T12:00:00');end.setDate(end.getDate()+2);body='<h2>Notation après tournoi</h2><p>Pense à te connecter pour noter les joueurs.</p><p>Le lien est valable <b>48 h après la clôture officielle</b>. Exemple de fin de période : '+esc(end.toLocaleString('fr-FR'))+'.</p><p>La connexion et les autorisations seront celles du module de notation existant.</p>'}
 else if(kind==='history')body='<h2>Le précédent rendez-vous</h2><p>Données de démonstration.</p><table><thead><tr><th>Équipe</th><th>Points</th></tr></thead><tbody><tr><td>Les Bleus</td><td>6</td></tr><tr><td>Les Blancs</td><td>3</td></tr></tbody></table>';
 $('previewDialogBody').innerHTML=body;if(!$('previewDialog').open)$('previewDialog').showModal();
}
function act(action){
 notice='';const p=person(selected);
 if(action==='solo'||action==='team-mode'){mode=mode==='team'?'solo':'team';render();return}
 if(['live','draw','rate','history'].includes(action)){showDialog(action);return}
 if(action==='goal'){score++;render();showDialog('live');return}
 if(action==='vote'||action==='redraw'){if(action==='redraw'&&formValues['redraw:'+selected])return;formValues['redraw:'+selected]=action==='redraw';$('previewDialogBody').innerHTML='<h2>Proposition simulée</h2><p>Ton avis a été pris en compte dans cette prévisualisation. La décision finale reste à l’administrateur.</p>';return}
 if(action==='simple-rate'){ $('previewDialogBody').innerHTML='<h2>Noter mon match</h2><p>Le participant peut accéder au bilan du match et à la notation. Action fictive.</p>';if(!$('previewDialog').open)$('previewDialog').showModal();return}
 if(action==='simple-payment'){$('previewDialogBody').innerHTML='<h2>Paiement de démonstration</h2><p>Aucun règlement n’est effectué. Le paiement ne réserve pas de place.</p>';if(!$('previewDialog').open)$('previewDialog').showModal();return}
 if(action==='roster'){const team=Math.floor(registered().indexOf(p)/config.teamSize);if(team<0)return;$('previewDialogBody').innerHTML='<h2>Ma composition · Équipe '+(team+1)+'</h2>'+attendees().slice(team*config.teamSize,(team+1)*config.teamSize).map(m=>'<p>'+esc(m.name)+'</p>').join('');if(!$('previewDialog').open)$('previewDialog').showModal();return}
 if(action==='leave'){personalActions.set(selected||'visitor','withdraw');render();return}
 if(action==='cancel-edit'){personalActions.delete(selected||'visitor');render();return}
 if(action==='confirm-leave'){
  if(!$('pvWithdrawReason')?.value.trim()){notice='Indique le motif de désinscription.';render();return}
  if(eventType==='simple'&&simpleRole==='visitor')simpleGuestStatus='';else if(p){p.registered=false;p.status=''}
  personalActions.delete(selected||'visitor');delete formValues.pvWithdrawReason;notice='Désinscription enregistrée dans le test uniquement.';render(false);return
 }
 if(action.startsWith('cooler-')){
  if(action==='cooler-save'){const c=coolerChoices.get(selected||'visitor');if(c==='item'&&!$('pvCoolerItem')?.value.trim())notice='Indique ce que tu apportes.';else notice='Contribution enregistrée dans le test uniquement.'}
  else {coolerChoices.set(selected||'visitor',action.slice(7));if(action==='cooler-none')notice='Choix enregistré dans le test.'}
  render();return
 }
 if(eventType==='simple'){
  if(!['open','full'].includes(phase))return;
  if(action==='simple-decline'){simpleRole='member';notice='Invitation refusée dans le test.';render();return}
  if(action==='simple-join'){
   if(simpleRole==='visitor'?!$('pvSimpleGuest')?.value.trim():!p){notice='Renseigne ton profil fictif.';render();return}
   const status=joinStatus({access:config.access,invited:simpleRole==='invited',full:phase==='full'||occupancy()>=config.capacity});
   if(status==='blocked'){notice='Invitation nécessaire.';render();return}
   if(simpleRole==='visitor')simpleGuestStatus=status;else{p.status=status;p.registered=status==='confirmed'}
   notice=status==='confirmed'?'Inscription confirmée dans le test.':status==='requested'?'Demande envoyée dans le test.':'Inscription sur liste d’attente dans le test.';render();return
  }return
 }
 if(phase!=='open')return;
 if(action==='guest-yes'||action==='guest-no'){guestChoices.set(selected,action==='guest-yes');if(action==='guest-no')guestDone.add(selected);else guestDone.delete(selected);render();return}
 if(action==='edit-guests'){guestChoices.set(selected,true);guestDone.delete(selected);personalActions.set(selected,'guests');render();return}
 if(action==='guests-done'){
  if($('pvGuestName')?.value.trim()){if(!addGuest()) {render();return}}
  guestDone.add(selected);personalActions.delete(selected);render(false);return
 }
 if(action.startsWith('remove-guest:')){const list=guestLists.get(selected)||[];list.splice(Number(action.split(':')[1]),1);render();return}
 if(action==='edit-cooler'){personalActions.set(selected,'cooler');render();return}
 if(action==='not-coming'){notice='Ton absence est prise en compte dans le test. Tes invités restent inscrits.';render();return}
 if(action==='code'){const v=$('pvTeamCode').value.trim();if(!/^\d{6}$/.test(v)){notice='Saisis les 6 chiffres du code de démonstration.'}else codeValid=true;render();return}
 if(action==='team-guest'){teamGuestCount=Math.min(config.teamSize-1,teamGuestCount+1);render();return}
 if(action==='team'){
  const creator=$('pvTeamCreator').value,name=$('pvTeamName').value.trim(),color=document.querySelector('input[name="pvColor"]:checked');
  const mates=[...$('previewPage').querySelectorAll('[id^="pvMate-"]:checked')].map(e=>e.id.slice(7)).filter(id=>id!==creator),guests=[...$('previewPage').querySelectorAll('[id^="pvTeamGuest"]')].filter(e=>e.value.trim());
  if(!creator||!name||!color)notice='Choisis le créateur, le nom et la couleur des maillots.';else if(1+mates.length+guests.length>config.teamSize)notice='Cette équipe dépasse '+config.teamSize+' joueurs.';else notice='Équipe validée dans le test uniquement. Aucune invitation envoyée.';render();return;
 }
 if(!p){notice='Choisis ton nom pour essayer cette action.';render();return}
 if(action==='join'){if(occupancy()>=config.capacity&&!p.registered){p.status='waiting';notice='Tu es sur la liste d’attente.'}else{p.registered=true;p.status='confirmed';paymentChoices.set(selected,$('pvPayOnline')?.checked?'Paiement en ligne simulé':'À régler sur place');notice='Inscription confirmée dans le test uniquement.'}}
 if(action==='guest'){if(addGuest()){render(false);return}}

 render();
}
function addGuest(){
 const name=$('pvGuestName')?.value.trim(),level=$('pvGuestLevel')?.value,member=$('pvGuestMember')?.checked;
 if(!name||!level||(member&&!$('pvGuestPhone')?.value.trim())){notice='Indique le nom, le niveau et, si nécessaire, le mobile fictif.';return false}
 const list=guestLists.get(selected)||[];list.push({name,level,status:occupancy()>=config.capacity?'waiting':'confirmed'});guestLists.set(selected,list);
 for(const id of ['pvGuestName','pvGuestLevel','pvGuestPhone','pvGuestMember'])delete formValues[id];
 notice='Invité ajouté dans le test uniquement.';return true
}
function resetDates(){
 const d=new Date();d.setDate(d.getDate()+((7-d.getDay())%7||7));const iso=x=>[x.getFullYear(),String(x.getMonth()+1).padStart(2,'0'),String(x.getDate()).padStart(2,'0')].join('-');
 const f=$('previewConfig').elements;f.date.value=iso(d);d.setDate(d.getDate()-1);f.deadline.value=iso(d)+'T22:00';
}
function switchType(type){
 eventType=type;const simple=type==='simple',f=$('previewConfig').elements;
 document.querySelectorAll('[data-tournament]').forEach(e=>e.hidden=simple);document.querySelectorAll('[data-simple]').forEach(e=>e.hidden=!simple);
 f.title.value=simple?'SWÉ simple du dimanche':'SWÉ du dimanche';f.capacity.value=simple?10:35;f.count.value=simple?7:14;f.duration.value=simple?60:10;
 phase='open';$('previewPhase').innerHTML=stages(type).map(([v,n],i)=>'<option value="'+v+'">'+(i+1)+' · '+n+'</option>').join('');generate();
}
$('previewType').onchange=e=>switchType(e.target.value);
$('previewConfig').addEventListener('submit',e=>{e.preventDefault();generate()});
$('emptyInstructions').onclick=()=>{const f=$('previewConfig').elements;f.general.value='';for(const n of ['observe','evening','rating','redraw'])f.namedItem(n).checked=false;config=readConfig();notice='';render();$('configFeedback').textContent='Tous les encarts de consignes sont masqués.'};
$('previewPhase').onchange=e=>{phase=stages(eventType).some(([v])=>v===e.target.value)?e.target.value:'open';notice='';render()};
document.querySelectorAll('[data-size]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-size]').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));$('previewStage').style.width=b.dataset.size==='full'?'100%':b.dataset.size+'px'});
$('previewPage').addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b){e.preventDefault();act(b.dataset.action)}});
$('previewPage').addEventListener('change',e=>{if(e.target.id==='pvPlayer'){selected=e.target.value;notice='';for(const id of ['pvGuestName','pvGuestLevel','pvGuestMember','pvGuestPhone','pvWithdrawReason','pvPledge','pvCoolerItem','pvPayOnline','pvPayOnsite'])delete formValues[id];render(false)}else if(e.target.id==='pvSimpleRole'){simpleRole=e.target.value;selected='';notice='';delete formValues.pvSimpleRole;render(false)}else if(e.target.id==='pvGuestMember')$('pvGuestPhoneWrap').hidden=!e.target.checked});
$('previewDialogBody').addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b){e.preventDefault();act(b.dataset.action)}});
$('closePreviewDialog').onclick=()=>$('previewDialog').close();
resetDates();switchType('tournament');
})();

