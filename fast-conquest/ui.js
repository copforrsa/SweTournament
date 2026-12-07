/* Fast Conquête organizer integration. No private vote or rating enters public state. */
(()=>{
'use strict';
const phases={qualification:'Qualifications',conquest_1:'Conquête 1',conquest_2:'Conquête 2',finals:'Finales',finished:'Tournoi terminé'};
let cached=null,loading=false,pending=false,timer,deepNoteLinkHandled=false;const drafts=new Map();
const t=()=>{try{return currentTour()}catch(_){return null}};
const n=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x};
const team=id=>(S.teams||[]).find(x=>x.id===id)?.name||'Équipe';
const player=id=>(S.players||[]).find(x=>x.id===id)?.name||'Joueur';
const button=(label,fn,disabled=false)=>{const b=n('button',label);b.type='button';b.disabled=disabled||pending;b.onclick=fn;return b};
async function refresh(force=false){
 if(document.querySelector('#view-home.active'))inbox().catch(()=>{});
 openDeepNoteLink().catch(()=>{});
 const tour=t();if(tour?.format!=='fast_conquest'){document.getElementById('fastConquestPanel')?.remove();cached=null;return}
 if(!force&&!document.querySelector('#view-matches.active,#view-teams.active'))return;
 if(loading)return;if(!force&&cached?.id===tour.id&&Date.now()-cached.at<5000){mount();return}
 loading=true;try{const r=await sb.rpc('fast_conquest_context',{p_tournament_id:tour.id});if(r.error)throw r.error;if(t()?.id===tour.id){if(r.data.tournament)Object.assign(tour,r.data.tournament);const matchKey=data=>JSON.stringify((data?.matches||[]).map(m=>[m.id,m.status,m.pitch,m.scoring_digest]));if((r.data.matches?.length||(S.matches||[]).length)&&matchKey(r.data)!==matchKey(cached?.data))await loadTournament();cached={id:tour.id,at:Date.now(),data:r.data};mount();if(typeof renderMatches==='function'&&(S.matches||[]).length)renderMatches(false)}}catch(e){cached=null;window.SWE_FAST_CONQUEST_CONTEXT=null;document.getElementById('fastConquestPanel')?.remove();if(typeof renderMatches==='function'&&(S.matches||[]).length)renderMatches(false);if(force)toast(e.message||'Accès Fast Conquête refusé')}finally{loading=false}
}
async function openDeepNoteLink(){
 const id=new URLSearchParams(location.search).get('fast_notes');if(!id||deepNoteLinkHandled||!S.session?.user)return;deepNoteLinkHandled=true;
 try{await openNotes(id);const url=new URL(location.href);url.searchParams.delete('fast_notes');history.replaceState(null,'',url)}catch(_){deepNoteLinkHandled=false}
}
async function act(action,payload={},engine=false){
 if(pending)return;const tour=t();if(tour?.format!=='fast_conquest')return;
 pending=true;mount();try{
  const r=engine?await sb.functions.invoke('fast-conquest',{body:{tournamentId:tour.id,action,...payload}}):await sb.rpc(action==='generate'?'fast_conquest_generate_teams':'fast_conquest_manage',action==='generate'?{p_tournament_id:tour.id}:{p_tournament_id:tour.id,p_action:action,p_payload:payload});
  if(r.error){let message=r.error.message;try{const body=await r.error.context?.json();if(body?.error)message=body.error}catch(_){}throw Error(message)}
  if(r.data?.error)throw Error(r.data.error);
  if(t()?.id!==tour.id)return;
  if(r.data?.tournament)Object.assign(tour,r.data.tournament);const completed=(S.matches||[]).find(x=>x.format_slot==='fast:'+payload.matchId);await loadTournament();if(action==='finish'&&completed)window.SWE_MATCH_COMMON_4302?.selectNextMatch?.(completed);cached=null;toast('Enregistré ✓');
 }catch(e){toast(e.message||'Action impossible')}finally{pending=false;await refresh(true);renderMatches(false)}
}
let inboxBusy=false,inboxKey='',inboxAt=0;
async function inbox(){
 if(inboxBusy||!S.workspace?.id||!S.session?.user||S.publicMode||document.hidden||!navigator.onLine)return;
 const key=S.session.user.id+':'+S.workspace.id;
 const fast=(S.tournaments||[]).some(t=>t.format==='fast_conquest'&&t.status!=='finished');
 if(key===inboxKey&&Date.now()-inboxAt<(fast?10000:120000))return;
 inboxKey=key;inboxAt=Date.now();
 inboxBusy=true;try{const {data,error}=await sb.rpc('fast_conquest_inbox',{p_workspace_id:S.workspace.id});if(error||!Array.isArray(data)||key!==S.session?.user?.id+':'+S.workspace?.id)return;
 let box=document.getElementById('fastConquestInbox');if(!data.length){box?.remove();return}const home=document.getElementById('view-home');if(!home)return;
 if(!box){box=n('section');box.id='fastConquestInbox';box.className='fast-conquest';box.setAttribute('aria-live','polite');home.prepend(box)}const sig=JSON.stringify(data);if(box.dataset.signature===sig)return;box.dataset.signature=sig;box.replaceChildren();box.append(n('h3','Salon de Vote et appréciations · Fast Conquête'));
 for(const item of data)box.append(button((item.vote_open?'🗳️ Vote ouvert':item.notes_open?'⭐ Notes de fin de tournoi':'🗳️ Préparer le vote de composition')+' · '+(item.name||'Fast Conquête'),async()=>{if(item.notes_open){await openNotes(item.id);return}await loadAll();S.activeTour=item.id;await loadTournament();cached=null;if(!item.notes_open){window.SWETeamDrawSalonV2?.open(item.id);return}setView('matches');renderMatches(false);await refresh(true)}));
 }finally{inboxBusy=false}
}
async function openNotes(tournamentId){
 let dialog=document.getElementById('fastNotesDialog');dialog?.remove();dialog=n('dialog');dialog.id='fastNotesDialog';dialog.className='swe-notes-salon';dialog.style.cssText='position:fixed;margin:auto;width:min(1000px,94vw);max-height:90vh;overflow:auto;z-index:100000;padding:22px;background:#f7fbff;color:#102342;border:1px solid #bcd3ed;border-radius:20px;box-shadow:0 25px 70px rgba(2,18,35,.36)';dialog.setAttribute('aria-label','Salon de notation confidentiel');document.body.append(dialog);
 const style=n('style');style.textContent='#fastNotesDialog [data-note-player]>label,#fastNotesDialog [data-note-player]>h4{font-size:1.2rem;font-weight:800;color:#124da0}#fastNotesDialog [data-note-player]>label select{font-size:1rem;font-weight:400}#fastNotesDialog [data-note-player]>.swe-note-current{font-size:1.1rem;font-weight:800;color:#075c48;background:#dff5ec;border:1px solid #82c7ad;border-radius:10px;padding:10px 12px;line-height:1.4}#fastNotesDialog::backdrop{background:rgba(5,20,35,.66)}#fastNotesDialog h2{color:#173b67}#fastNotesDialog [data-note-team]{background:#fff;border:1px solid #c9dceb;border-radius:16px;padding:14px;margin:14px 0}#fastNotesDialog [data-note-player]{background:#eef5fb;border:1px solid #d7e3ef;border-radius:11px;padding:12px;margin:9px 0;display:grid;grid-template-columns:minmax(140px,1fr) minmax(0,2fr) 140px;align-items:end;gap:12px}#fastNotesDialog [data-note-player] label{display:grid;gap:6px;min-width:0;margin:0}#fastNotesDialog [data-note-player] select{width:100%;box-sizing:border-box;min-height:44px}#fastNotesDialog [data-note-player] button{width:100%;min-height:44px}#fastNotesDialog [data-note-player]>p{margin:0}#fastNotesDialog [data-note-player]>[role=status]{grid-column:1/-1}#fastNotesDialog [data-note-player]>[role=status]:empty{display:none}#fastNotesDialog .swe-note-initial{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}#fastNotesDialog .swe-note-initial h4,#fastNotesDialog .swe-note-initial>p,#fastNotesDialog .swe-note-initial .swe-note-role{grid-column:1/-1;margin:0}#fastNotesDialog .swe-note-initial button{grid-column:2;justify-self:end}@media(max-width:600px){#fastNotesDialog [data-note-player]:not(.swe-note-initial){grid-template-columns:minmax(0,1fr) 120px}#fastNotesDialog [data-note-player]:not(.swe-note-initial)>p:first-child{grid-column:1/-1}#fastNotesDialog .swe-note-initial{gap:10px}}#fastNotesDialog [hidden]{display:none!important}#fastNotesDialog button{background:#1762bf;color:#fff;border:1px solid #1762bf;border-radius:10px;min-height:40px;padding:8px 14px}#fastNotesDialog select,#fastNotesDialog input{background:#fff;color:#102342;border:1px solid #bcd3ed;border-radius:10px;padding:9px}';dialog.append(style);const close=button('Fermer',()=>dialog.close());dialog.append(close,n('h2','Votes / Notes de fin de tournoi'),n('p','Chargement du salon…'));dialog.showModal();dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 try{
  const {data:c,error}=await sb.rpc('fast_conquest_context',{p_tournament_id:tournamentId});if(error)throw error;if(!c.can_note)throw Error('Seuls l’organisateur et les co-gestionnaires désignés présents peuvent noter.');if(!c.notes_open)throw Error(c.notes_closed?'Les votes sont clôturés.':'Le salon sera ouvert à la fin du tournoi.');
  const completionResult=await sb.rpc('fast_conquest_note_completion_status',{p_tournament_id:tournamentId});if(completionResult.error)throw completionResult.error;let completion=completionResult.data||{complete:false,rated:0,expected:0};let accessSummary=[];if(c.admin){const progress=await sb.rpc('fast_conquest_note_access_summary',{p_tournament_id:tournamentId});if(progress.error)throw progress.error;accessSummary=progress.data||[]}
  if(!dialog.isConnected)return;dialog.replaceChildren(style,close,n('h2','Votes / Notes de fin de tournoi'),n('p','Confidentiel · notes sur 10 modifiables jusqu’à la clôture.'));
  if(c.admin){const voted=accessSummary.filter(x=>x.has_voted).length,done=accessSummary.filter(x=>x.completed).length,progress=n('section');progress.style.cssText='margin:0 0 18px;padding:14px;border:1px solid #89b5e5;border-radius:14px;background:#eaf4ff';progress.append(n('h3','Suivi des accès et évaluations'),n('p',accessSummary.length+' personne'+(accessSummary.length>1?'s':'')+' autorisée'+(accessSummary.length>1?'s':'')+' · '+voted+' a/ont voté · '+done+' a/ont terminé.'));for(const row of accessSummary){const line=n('p');line.style.cssText='margin:7px 0;padding:9px 10px;border-radius:9px;background:'+(row.completed?'#dff5ec':row.has_voted?'#fff3d5':'#fff')+';font-weight:700';line.textContent=(row.completed?'✓ ':row.has_voted?'◔ ':'○ ')+row.name+' · accès autorisé · '+Number(row.rated||0)+' joueur'+(Number(row.rated||0)>1?'s':'')+' évalué'+(Number(row.rated||0)>1?'s':'')+' / '+Number(row.expected||0)+(row.completed?' · terminé':row.has_voted?' · en cours':' · pas encore voté');progress.append(line)}dialog.append(progress)}
  const known=new Map((S.players||[]).map(p=>[p.id,p.name]));for(const p of c.participant_details||[])known.set(p.id,p.name);
  const selfIds=new Set((c.note_peers?.self||[]).map(String));
  const roster=[...(c.participants||[])].filter(id=>!selfIds.has(String(id))).sort((a,b)=>(known.get(a)||'').localeCompare(known.get(b)||'','fr'));
  const counter=n('p',roster.length+' joueurs du tournoi · '+(c.my_notes||[]).filter(n=>n.rating!=null||n.initial_skills).length+' notés');dialog.append(counter);
  const search=n('input');search.type='search';search.placeholder='Rechercher un joueur';search.setAttribute('aria-label','Rechercher un joueur du tournoi');dialog.append(search);if(c.admin)dialog.append(button('Clôturer les notes',async()=>{if(!confirm('Clôturer les notes et appliquer les moyennes une seule fois ?'))return;const r=await sb.rpc('fast_conquest_manage',{p_tournament_id:tournamentId,p_action:'close_notes',p_payload:{}});if(r.error){toast(r.error.message);return}dialog.close();await refresh(true);toast('Notes clôturées et moyennes appliquées ✓')}));const filter=picker('Afficher les joueurs',[['all','Tous'],['with','A joué avec moi'],['against','A joué contre moi']],'all');dialog.append(filter.l);
  if(!c.note_peers?.linked){filter.s.querySelectorAll('option').forEach(o=>{if(o.value!=='all')o.disabled=true});dialog.append(n('p','Associe ton profil joueur pour utiliser les filtres avec moi / contre moi.'))}
  const groups=new Map(),assigned=new Set();
  for(const team of c.note_teams||[]){const section=n('section');section.dataset.noteTeam=team.id;section.style.cssText='margin-top:18px;padding:12px;border:1px solid #b7816b;border-radius:12px';section.append(n('h3',team.name));groups.set(team.id,section);for(const id of team.players||[])if(!assigned.has(id))assigned.add(id);dialog.append(section)}
  const others=n('section');others.dataset.noteTeam='other';others.append(n('h3','Remplaçants / autres participants'));dialog.append(others);
  const applyFilter=()=>{const allowed=filter.s.value==='all'?null:new Set(c.note_peers?.[filter.s.value]||[]);let visible=0;for(const card of dialog.querySelectorAll('[data-note-player]')){card.hidden=!card.dataset.notePlayer.includes(search.value.trim().toLocaleLowerCase('fr'))||!!(allowed&&!allowed.has(card.dataset.noteId));if(!card.hidden)visible++}for(const section of dialog.querySelectorAll('[data-note-team]'))section.hidden=![...section.querySelectorAll('[data-note-player]')].some(card=>!card.hidden);counter.textContent=visible+' / '+roster.length+' joueurs affichés · '+(c.my_notes||[]).filter(n=>n.rating!=null||n.initial_skills).length+' notés'};
  search.oninput=applyFilter;filter.s.onchange=applyFilter;
  if((c.participants||[]).some(id=>!known.has(id))){const r=await sb.from('players').select('id,name').in('id',c.participants);if(r.error)throw r.error;for(const p of r.data||[])known.set(p.id,p.name)}
  for(const id of roster){
   const prior=(c.my_notes||[]).find(x=>x.player_id===id),name=known.get(id)||'Joueur',detail=(c.participant_details||[]).find(p=>p.id===id),initial=!!prior?.initial_skills||!!detail?.requires_initial,pick=initial?null:picker(name,noteOptions(),prior?.rating??'');const fields={};if(initial){for(const [key,label] of [['cardio','Cardio'],['dribble','Dribble'],['collectif','Collectif'],['frappe','Frappe']])fields[key]=picker(label,[['','Choisir'],...Array.from({length:5},(_,i)=>[String(i+1),String(i+1)+' / 5'])],prior?.initial_skills?.[key]??'');fields.preferred_role=picker('Rôle de prédilection',[['','Choisir le rôle'],['defenseur','Défenseur'],['metronome','Métronome'],['ratisseur','Ratisseur'],['finisseur','Finisseur'],['dribbleur','Dribbleur'],['frappeur','Frappeur'],['top_player','Top player']],prior?.initial_skills?.preferred_role??'');}
   const card=n('section');card.dataset.notePlayer=name.toLocaleLowerCase('fr');card.dataset.noteId=id;card.style.cssText='padding:12px';const obs={value:prior?.comment||''};const status=n('p');status.setAttribute('role','status');if(detail){const ratingLabel=n('p',detail.current_rating==null?'Pas encore noté':'Note actuelle : '+Number(detail.current_rating).toFixed(1)+' / 10');ratingLabel.className='swe-note-current';card.append(ratingLabel)}
   const save=button('Enregistrer',async()=>{if(initial?Object.values(fields).some(f=>f.s.value===''):pick.s.value===''){status.textContent=initial?'Complète les quatre critères et le rôle.':'Choisis une note sur 10.';return}save.disabled=true;try{const r=await sb.rpc('fast_conquest_manage',{p_tournament_id:tournamentId,p_action:'note',p_payload:{playerId:id,...(initial?{initialSkills:Object.fromEntries(Object.entries(fields).map(([key,f])=>[key,key==='preferred_role'?f.s.value:Number(f.s.value)]))}:{rating:Number(pick.s.value)}),comment:obs.value}});if(r.error)throw r.error;status.textContent='Enregistré ✓';const existing=(c.my_notes||[]).find(n=>n.player_id===id);const saved=initial?{initial_skills:Object.fromEntries(Object.entries(fields).map(([key,f])=>[key,key==='preferred_role'?f.s.value:Number(f.s.value)]))}:{rating:Number(pick.s.value)};if(existing)Object.assign(existing,saved);else(c.my_notes||(c.my_notes=[])).push({player_id:id,...saved});applyFilter()}catch(e){status.textContent=e.message||'Enregistrement impossible'}finally{save.disabled=false}});
   if(initial){card.classList.add('swe-note-initial');fields.preferred_role.l.classList.add('swe-note-role');card.prepend(n('h4',name),n('p','Première évaluation par toi · quatre critères et rôle de prédilection'));for(const field of Object.values(fields))card.append(field.l);card.append(save,status)}else card.append(pick.l,save,status);const team=(c.note_teams||[]).find(team=>(team.players||[]).includes(id));(groups.get(team?.id)||others).append(card);
  }
  applyFilter();
  const completionBox=n('section');completionBox.style.cssText='position:sticky;bottom:0;display:flex;align-items:center;justify-content:space-between;gap:12px;margin:18px 0 2px;padding:14px;border:2px solid #e5ae44;border-radius:14px;background:#102e54;color:#fff;box-shadow:0 10px 24px #0b20394d';const completionText=n('p');completionText.style.margin='0';const completionButton=button('',async()=>{completionButton.disabled=true;try{const r=await sb.rpc('fast_conquest_complete_notes',{p_tournament_id:tournamentId,p_complete:!completion.complete});if(r.error)throw r.error;completion=r.data||completion;renderCompletion()}catch(e){completionBox.style.background='#8b1e2d';completionText.textContent=e.message||'Validation impossible';setTimeout(renderCompletion,4500)}finally{completionButton.disabled=false}});const renderCompletion=()=>{completionBox.style.background=completion.complete?'#075c48':'#102e54';completionText.textContent=completion.complete?'✓ Évaluation terminée · tu peux encore modifier tes notes avant la clôture.':'Tu as évalué '+Number(completion.rated||0)+' joueur'+(Number(completion.rated||0)>1?'s':'')+' sur '+Number(completion.expected||0)+'.';completionButton.textContent=completion.complete?'Reprendre l’évaluation':'J’ai terminé mon évaluation';};completionBox.append(completionText,completionButton);dialog.append(completionBox);renderCompletion();
 }catch(e){dialog.append(n('p',e.message||'Impossible d’ouvrir le salon.'))}
}
function noteOptions(){return [['','Choisir une note sur 10'],...Array.from({length:21},(_,i)=>[String(i/2),String(i/2)+' / 10'])]}
function picker(label,options,value){const l=n('label',label),s=n('select');for(const [id,name] of options){const o=n('option',name);o.value=id;s.append(o)}if(value!==undefined)s.value=value;s.dataset.fastDraft=label;l.append(s);return {l,s}}
function mount(){
 const tour=t(),host=document.getElementById('matchesList');if(!host||tour?.format!=='fast_conquest'||cached?.id!==tour.id)return;
 let box=document.getElementById('fastConquestPanel');if(!box){box=n('section');box.id='fastConquestPanel';box.className='fast-conquest';host.prepend(box)}
 const c=cached.data,signature=JSON.stringify([c,pending,S.teams,S.coorgs,S.players]);if(box.dataset.signature===signature)return;box.dataset.signature=signature;for(const el of box.querySelectorAll('[data-fast-draft]'))drafts.set(tour.id+':'+el.dataset.fastDraft,el.value);const overviewOpen=box.querySelector('[data-fast-overview]')?.open===true;box.replaceChildren();
 const panel=box;let overview=null;
 if(c.state){
  const heading=n('div');heading.className='fast-match-heading';heading.style.cssText='display:flex;align-items:center;gap:10px;flex-wrap:wrap';
  const title=n('h2','⚔️ Fast Conquête');title.style.margin='0';heading.append(title,n('strong',phases[c.state.phase]),button('Actualiser',()=>refresh(true)));panel.append(heading);
  overview=n('details');overview.dataset.fastOverview='';overview.open=overviewOpen;overview.append(n('summary','Progression et réglages du tournoi'));panel.append(overview);box=n('div');overview.append(box);
 }
 if(!c.state)box.append(n('h2','⚔️ Fast Conquête'),n('p','Deux matchs de qualification, puis la conquête des trois terrains.'));
 box.append(n('strong',c.state?phases[c.state.phase]:'Composition des équipes'));
 box.append(n('p','Carrefour · Terres du Roi | Mercedes · Terrain des Conquérants | Boulogne · Terres des Bannis'));
 if(!c.state||c.state.qualificationMethod==='balanced_levels')box.append(n('p','Qualifications : deux tours, deux adversaires différents et changement de terrain. Le calendrier minimise les écarts de niveau entre les équipes validées.'));
 if((S.teams||[]).length!==6)box.append(n('p','⚠️ Exactement six équipes sont requises.'));
 const controls=n('div');controls.className='fast-actions';
 if(!c.state)controls.append(button('Actualiser',()=>refresh(true)));
 if(c.mode==='collaborative'&&c.entitled&&!c.admin&&!c.state)controls.append(button('Ouvrir le salon · 5 tirages',()=>window.SWETeamDrawSalonV2?.open(tour.id)));
 if(c.admin&&c.entitled&&!c.state){
  if(c.mode==='collaborative')controls.append(button('Ouvrir le salon · 5 tirages',()=>window.SWETeamDrawSalonV2?.open(tour.id),c.locked));else controls.append(button('Générer six équipes équilibrées',()=>{if(!S.teams.length||confirm('Remplacer les compositions actuelles par six équipes équilibrées ?'))act('generate')},c.locked||c.vote_open));
  controls.append(button(c.locked?'Déverrouiller les équipes':'Verrouiller les équipes',()=>act(c.locked?'unlock':'lock'),S.teams.length!==6||(c.mode==='collaborative'&&!c.locked&&tour.team_review_status!=='approved')));
  controls.append(button('Lancer les qualifications',()=>act('start',{},true),!c.locked||S.teams.length!==6));
  if(c.mode!=='collaborative'){const details=n('details'),title=n('summary','Co-gestionnaires désignés');details.append(title);
  const checkboxes=[];for(const co of S.coorgs||[]){if(co.active===false)continue;const l=n('label'),chk=n('input');chk.type='checkbox';chk.value=co.user_id;chk.checked=(c.evaluators||[]).includes(co.user_id);l.append(chk,document.createTextNode(co.first_name||co.display_name||co.name||player(co.linked_player_id)));details.append(l);checkboxes.push(chk)}
  details.append(button('Enregistrer les co-gestionnaires',()=>act('designate',{users:checkboxes.filter(x=>x.checked).map(x=>x.value)}),c.locked));box.append(details);}
 }
 if(c.admin&&c.entitled){
  const cap=n('details');cap.append(n('summary','Capitaines et remplaçants'));
  for(const tm of S.teams||[]){const options=[['','Choisir le capitaine'],...(c.captain_candidates||[]).filter(x=>x.team_id===tm.id).map(x=>[x.user_id,player(x.player_id)])];const pick=picker(tm.name,options,c.captains?.find(k=>k.team_id===tm.id)?.user_id||'');pick.s.onchange=()=>pick.s.value&&act('captain',{teamId:tm.id,userId:pick.s.value});cap.append(pick.l)}
  const subs=(S.tPlayers||[]).filter(x=>x.present&&x.is_substitute);if(subs.length){const tp=picker('Équipe',(S.teams||[]).map(x=>[x.id,x.name])),sp=picker('Remplaçant',subs.map(x=>[x.player_id,player(x.player_id)]));cap.append(tp.l,sp.l,button('Enregistrer le refus de cette équipe',()=>act('refuse_sub',{teamId:tp.s.value,playerId:sp.s.value,refused:true})),button('Autoriser ce remplaçant',()=>act('refuse_sub',{teamId:tp.s.value,playerId:sp.s.value,refused:false})));}box.append(cap);
 }

 if(c.state){const state=c.state;if(state.matches.some(m=>m.deleted)){box.append(n('p','Un match a été supprimé. Régénère les rencontres manquantes pour poursuivre.'));if(c.admin&&c.entitled)controls.append(button('Régénérer les matchs supprimés',()=>act('repair',{},true)));}if(state.phase==='qualification'&&state.matches.filter(m=>m.phase==='qualification').every(m=>m.status==='finished')&&!state.ranking){
   const next=n('section');next.className='fast-next-phase';next.setAttribute('aria-label','Passage à Conquête 1');
   const groups=window.SWE_FAST_ENGINE.tiedGroups(window.SWE_FAST_ENGINE.standings(state));
   next.append(n('p','Qualifications terminées · Égalité parfaite : '+groups.map(g=>g.map(team).join(' / ')).join(' ; ')+'. Départage requis avant Conquête 1.'));
   if(c.admin&&c.entitled){
    if(!state.draw)next.append(button('Départager les équipes à égalité',()=>act('draw',{},true)));
    else{next.append(n('p','Classement proposé : '+state.draw.ranking.map((id,i)=>(i+1)+'. '+team(id)).join(' · ')));next.append(button('Valider et générer Conquête 1',()=>act('validate_draw',{},true)));}
   }else next.append(n('p','L’organisateur doit valider le départage.'));
   if(overview)panel.insertBefore(next,overview);else panel.append(next);
  }
  for(const move of window.SWE_FAST_ENGINE.progression(state))box.append(n('p',team(move.team)+' · '+move.message));
  const rank=n('ol');for(const id of state.finalRanking||state.ranking||[])rank.append(n('li',team(id)));if(rank.childNodes.length)box.append(n('h3',state.finalRanking?'Classement final':'Classement des qualifications'),rank);
  if(state.champion)box.append(n('h2','🏆 Champion et 👑 Roi du terrain : '+team(state.champion)));
  if(c.notes_open||c.notes_closed){const notes=n('section');notes.append(n('h3','Votes / Notes de fin de tournoi'),n('p',c.notes_closed?'Votes clôturés':'Notes confidentielles et modifiables jusqu’à clôture.'));
   if(c.can_note&&c.notes_open)notes.append(button('Ouvrir le salon de notation',()=>openNotes(tour.id)));
   if(c.admin&&c.entitled){notes.append(button('Clôturer les votes',()=>{if(confirm('Clôturer les notes et les intégrer à l’historique ?'))act('close_notes')},!c.notes_open));for(const row of c.note_summary||[])notes.append(n('p',player(row.player_id)+' · '+Number(row.average).toFixed(1)+'/10 · '+row.voters+' avis'+(row.observations?.length?' · '+row.observations.join(' ; '):'')))}if(overview)panel.insertBefore(notes,overview);else box.append(notes);
  }
 }
 box.append(controls);for(const el of box.querySelectorAll('[data-fast-draft]')){const key=tour.id+':'+el.dataset.fastDraft;if(drafts.has(key))el.value=drafts.get(key)}window.SWE_FAST_CONQUEST_CONTEXT=c;
}
function finishControl(m,can,busy){
 const box=n('section');if(m.status==='finished'){box.append(button('✓ Match terminé',()=>{},true));if(cached?.data?.admin&&cached?.data?.entitled)box.append(button('Corriger le résultat',()=>{const home=prompt('Score '+team(m.home_team_id),m.home_score),away=home===null?null:prompt('Score '+team(m.away_team_id),m.away_score);if(away!==null&&confirm('Cette correction régénère les phases suivantes et efface leurs résultats. Continuer ?'))submitFinish(m,'correct',Number(home),Number(away))},busy));return box}
 const record=cached?.data?.matches?.find(x=>x.id===m.id);if(!m.pitch){box.append(n('p','Tour précédent à terminer avant ce match.'));return box}
 if(can)box.append(button('Terminer le match',()=>submitFinish(m,'finish',m.home_score,m.away_score),busy));return box;
}
function submitFinish(m,action,home,away){
 const payload={matchId:m.format_slot.replace(/^fast:/,''),homeScore:home,awayScore:away};
 if(m.format_stage!=='qualification'&&Number(home)===Number(away)){
  document.getElementById('fastPenaltyWinner')?.remove();
  if(!document.getElementById('fastPenaltyStyle')){const css=n('style');css.id='fastPenaltyStyle';css.textContent=`
#fastPenaltyWinner{box-sizing:border-box;width:min(440px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;margin:auto;padding:24px;border:2px solid #e9a13d;border-radius:20px;background:#fff;color:#172638;box-shadow:0 20px 70px #0005}
#fastPenaltyWinner::backdrop{background:#07152db3}
#fastPenaltyWinner .fast-penalty-label{display:block;color:#8b4804;font-size:12px;font-weight:850;letter-spacing:.08em}
#fastPenaltyWinner h3{margin:8px 0 10px;font-size:21px;line-height:1.3;color:#172638}
#fastPenaltyWinner .fast-penalty-score{margin:0 0 20px;font-weight:700;color:#4b6072;line-height:1.5;overflow-wrap:anywhere}
#fastPenaltyWinner .fast-penalty-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
#fastPenaltyWinner .fast-penalty-team{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:100px;width:100%;margin:0;padding:14px 10px;background:#fff8ed;color:#172638;border:2px solid #d9e2e8;border-top:6px solid #e99a28;border-radius:14px;font-size:17px;font-weight:850;white-space:normal;overflow-wrap:anywhere;box-shadow:none}
#fastPenaltyWinner .fast-penalty-team span{font-size:26px}
#fastPenaltyWinner .fast-penalty-team:hover{background:#ffebc3;border-color:#b87113}
#fastPenaltyWinner button:focus-visible{outline:3px solid #176ac8;outline-offset:3px}
#fastPenaltyWinner .fast-penalty-cancel{display:block;width:100%;min-height:44px;margin:18px 0 0;padding:10px;background:#f1f4f6;color:#405465;border:1px solid #cad6df;border-radius:10px;box-shadow:none}
`;document.head.append(css);}
  const dialog=n('dialog');dialog.id='fastPenaltyWinner';dialog.setAttribute('aria-labelledby','fastPenaltyTitle');
  const label=n('span','TIRS AU BUT');label.className='fast-penalty-label';const title=n('h3','Choisis l’équipe gagnante');title.id='fastPenaltyTitle';
  const score=n('p',team(m.home_team_id)+' · '+home+' — '+away+' · '+team(m.away_team_id));score.className='fast-penalty-score';dialog.append(label,title,score);
  const choices=n('div');choices.className='fast-penalty-choices';
  for(const id of [m.home_team_id,m.away_team_id]){const choice=button('',()=>{payload.penalties={winnerTeamId:id};dialog.close();dialog.remove();act(action,payload,true)});choice.className='fast-penalty-team';choice.append(n('span','🏆'),n('b',team(id)));const tm=(S.teams||[]).find(x=>x.id===id);if(tm){const color=typeof sweTeamColor==='function'?sweTeamColor(tm):tm.color;if(color)choice.style.borderTopColor=color;}choices.append(choice);}
  const cancel=button('Annuler',()=>{dialog.close();dialog.remove()});cancel.className='fast-penalty-cancel';
  dialog.append(choices,cancel);dialog.addEventListener('cancel',()=>dialog.remove());document.body.append(dialog);dialog.showModal();return;
 }
 act(action,payload,true);
}
function creation(){for(const id of ['view-matches','view-teams'])document.getElementById(id)?.classList.toggle('fast-format-view',t()?.format==='fast_conquest');const select=document.getElementById('tourFormat');if(!select)return;let option=select.querySelector('option[value="fast_conquest"]');if(!option){option=n('option','⚔️ Fast Conquête');option.value='fast_conquest';select.append(option)}option.disabled=!S.workspaceFeatures?.tournaments_enabled;const card=document.getElementById('tournamentAdminCard');card?.classList.toggle('fast-conquest',select.value==='fast_conquest');}
window.SWE_FAST_CONQUEST={refresh,act,finishControl,openNotes};document.addEventListener('swe:rendered',()=>{creation();clearTimeout(timer);timer=setTimeout(()=>refresh(),50)});document.addEventListener('change',e=>{if(e.target.id==='tourFormat')creation()});
const host=document.getElementById('matchesList');if(host)new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(()=>refresh(),100)}).observe(host,{childList:true});
document.addEventListener('swe:page-view',()=>refresh());
creation();refresh();setInterval(()=>{if(document.visibilityState!=='hidden')refresh()},10000);
})();
