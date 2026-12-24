/* Group-scoped memorable quotes; scoped to the current workspace. */
(()=>{
'use strict';
const E=id=>document.getElementById(id);
const state=()=>{try{return S}catch(_){return null}};
const allowed=s=>!!s?.session?.user?.id&&!!s.workspace?.id&&!s.publicMode&&(s.workspace.role==='admin'||(s.workspace.role==='coorganizer'&&s.myPermissions?.can_edit_player_personal_info===true));
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el};
let dialog=null,context=null;
function close(){if(dialog?.open)dialog.close();else dialog?.remove();dialog=null;context=null}
async function open(playerId,name,admin=null){
 const s=state();if(!admin&&!allowed(s))return;close();
 const uid=s?.session?.user?.id,wid=String(s?.workspace?.id);
 context=admin?null:{uid,wid,playerId};
 const d=document.createElement('dialog');d.id='sweGroupPhraseDialog';dialog=d;
 d.setAttribute('aria-labelledby','sweGroupPhraseTitle');
 d.innerHTML='<header><div><small>VIE DU GROUPE</small><h2 id="sweGroupPhraseTitle">Les petites phrases</h2><p data-phrase-name></p></div><button type="button" data-phrase-close aria-label="Fermer">×</button></header><div class="swe-phrase-body"><p>Les expressions cultes et les anecdotes du joueur. Réservé aux responsables autorisés du groupe.</p><div data-phrase-list></div><form><label for="swePhraseText">Ajouter une petite phrase</label><textarea id="swePhraseText" maxlength="240" rows="3" required placeholder="Ex. « C’était une passe, pas un tir ! »"></textarea><div class="swe-phrase-actions"><small data-phrase-count>0 / 240</small><button type="button" data-phrase-cancel hidden>Annuler la modification</button><button type="submit" class="primary" disabled>Enregistrer la phrase</button></div></form><p data-phrase-status role="status" aria-live="polite">Chargement…</p></div>';
 document.body.append(d);d.querySelector('[data-phrase-name]').textContent=name||'Joueur';
 const list=d.querySelector('[data-phrase-list]'),form=d.querySelector('form'),input=E('swePhraseText'),status=d.querySelector('[data-phrase-status]'),save=form.querySelector('button[type=submit]'),cancel=d.querySelector('[data-phrase-cancel]'),label=form.querySelector('label');
 let rows=[],editing=null,busy=false,loaded=false;
 const live=()=>dialog===d&&d.isConnected&&(admin||allowed(state())&&state().session.user.id===uid&&String(state().workspace.id)===wid);
 function controls(){save.disabled=busy||!loaded||!input.value.trim()||(!editing&&rows.length>=30);input.disabled=busy||!loaded;cancel.disabled=busy;list.querySelectorAll('button').forEach(btn=>btn.disabled=busy);d.querySelector('[data-phrase-count]').textContent=input.value.length+' / 240'}
 function reset(){editing=null;input.value='';label.textContent='Ajouter une petite phrase';save.textContent='Enregistrer la phrase';cancel.hidden=true;controls()}
 function paint(){
  list.replaceChildren();
  if(!rows.length)list.append(node('p','Aucune petite phrase enregistrée pour le moment.','swe-phrase-empty'));
  for(const item of rows){
   const card=node('article',null,'swe-phrase-item');card.append(node('blockquote','« '+item.phrase+' »'));
   const bar=node('div',null,'swe-phrase-actions');
   const date=new Date(item.updated_at||item.created_at);bar.append(node('small',Number.isFinite(date.getTime())?date.toLocaleDateString('fr-FR',{timeZone:'America/Martinique'}):''));
   const edit=node('button','Modifier');edit.type='button';edit.onclick=()=>{editing=item.id;input.value=item.phrase;label.textContent='Modifier la phrase';save.textContent='Enregistrer la modification';cancel.hidden=false;controls();input.focus()};
   const del=node('button','Supprimer','swe-phrase-delete');del.type='button';del.onclick=()=>{if(confirm('Supprimer cette petite phrase ?'))request('delete',item.id,null)};
   bar.append(edit,del);card.append(bar);list.append(card);
  }
  controls();
 }
 async function request(action,id=null,phrase=null){
  if(busy||!live())return;busy=true;status.textContent=action==='list'?'Chargement…':'Enregistrement…';controls();
  try{
   const r=await (admin||sb).rpc('manage_group_player_phrases_v1',{p_player_id:playerId,p_action:action,p_phrase_id:id,p_phrase:phrase});
   if(!live())return;if(r.error)throw r.error;
   rows=Array.isArray(r.data)?r.data:[];loaded=true;
   if(action==='add'||action==='edit'||(action==='delete'&&editing===id))reset();
   if(!admin&&action!=="list"){snapshot=null;schedule()}
   paint();status.textContent=action==='list'?'':action==='delete'?'Phrase supprimée.':'Phrase enregistrée.';
  }catch(err){if(live())status.textContent=err?.message||'Action impossible. Réessaie.'}
  finally{busy=false;if(live())controls()}
 }
 d.querySelector('[data-phrase-close]').onclick=close;d.onclose=()=>{d.remove();if(dialog===d){dialog=null;context=null}};
 cancel.onclick=reset;input.oninput=controls;form.onsubmit=e=>{e.preventDefault();if(!save.disabled)request(editing?'edit':'add',editing,input.value.trim())};
 d.showModal();request('list');
}
if(location.pathname.startsWith('/forssadmin/')){window.openPrivateNotes58=open;return}
let scope='',snapshot=null;
function paint65(slot,data){
 if(slot._snapshot===data)return;
 slot._snapshot=data;
 slot.replaceChildren();
 if(!data||data.pending){slot.textContent='Chargement des phrases…';return}
 if(data.error){
  const retry=node('button','Phrases indisponibles · Réessayer');
  retry.type='button';retry.onclick=()=>{snapshot=null;schedule()};slot.append(retry);return
 }
 const row=data.get(slot.dataset.id)||{};
 if(row.portrait)slot.append(node('small','PORTRAIT SWÉ'),node('blockquote',row.portrait));
 for(const [title,lines] of [['Phrases tournantes du SWÉ',row.monthly],['Notes privées du groupe',row.notes]]){
  if(!lines?.length)continue;
  const section=node('details');
  section.append(node('summary',title+' · '+lines.length));
  for(const line of lines)section.append(node('p',line));
  slot.append(section)
 }
 if(!slot.children.length)slot.append(node('small','Aucune phrase enregistrée'));
}
function fetch65(s){
 const key=s.session.user.id+'/'+s.workspace.id;
 if(scope===key&&snapshot)return;
 scope=key;
 const pending=snapshot={pending:true};
 sb.rpc('roster_phrases65',{wid:s.workspace.id}).then(({data,error})=>{
  if(snapshot!==pending)return;
  snapshot=error?{error:true}:new Map(data.map(r=>[String(r.player_id),r]));schedule()
 }).catch(()=>{if(snapshot===pending){snapshot={error:true};schedule()}});
}
function attach(){
 const s=state(),view=E('view-players');
 if(context&&(!allowed(s)||context.uid!==s.session.user.id||context.wid!==String(s.workspace.id)))close();
 if(!view||!view.classList.contains('active')||!allowed(s)){snapshot=null;view?.querySelectorAll('[data-group-phrases-button],.story65').forEach(x=>x.remove());return}
 fetch65(s);
 const players=new Map((s.players||[]).filter(p=>p.is_group_member!==false).map(p=>[String(p.id),p]));
 function add(host,id,name){
  if(!id||host.querySelector(':scope > [data-group-phrases-button]'))return;
  const btn=node('button','💬 Petites phrases','swe-group-phrases-button');btn.type='button';btn.dataset.groupPhrasesButton=id;btn.onclick=()=>open(id,name);
  host.append(btn);
 }
 for(const card of E('playersList')?.querySelectorAll(':scope > .player[data-player-id]')||[]){
  const p=players.get(card.dataset.playerId);if(!p)continue;let slot=card.querySelector('.story65');
  if(!slot){
   slot=node('section',null,'story65');slot.dataset.id=String(p.id);
   const body=node('div');slot.append(body);body.dataset.id=String(p.id);
   card.append(slot);
   add(slot,String(p.id),p.name);
   slot.lastChild.textContent='Gérer les notes privées';
  }
  paint65(slot.firstChild,snapshot);
 }
 for(const host of view.querySelectorAll('[data-group-phrase-player]'))add(host,host.dataset.groupPhrasePlayer,host.dataset.groupPhraseName);
}
let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;attach()})};
const view=E('view-players');if(view)new MutationObserver(schedule).observe(view,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
document.addEventListener('swe:rendered',schedule);document.addEventListener('swe:page-view',()=>{if(!E('view-players')?.classList.contains('active'))close();schedule()});window.addEventListener('pageshow',schedule);schedule();
})();