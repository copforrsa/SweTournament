(()=>{
'use strict';
const kinds={simple:'SWÉ',tournaments:'Tournois',league:'Ligue'};
const box=document.createElement('dialog');
box.id='received38';box.setAttribute('aria-labelledby','receivedTitle38');
box.innerHTML='<header><h2 id="receivedTitle38">Les invitations</h2><button type="button" aria-label="Fermer">×</button></header><nav aria-label="Type de compétition"></nav><div role="status"></div><section></section>';
document.body.append(box);
const nav=box.querySelector('nav'),status=box.querySelector('[role=status]'),list=box.querySelector('section');
let rows=[],kind='simple',version=0,busy=false;
function add(parent,tag,text){const el=document.createElement(tag);el.textContent=text;parent.append(el);return el}
function tick76(){
 for(const el of list.querySelectorAll('[data-expiry76]')){
  const left=Math.ceil((Date.parse(el.dataset.expiry76)-Date.now())/1000);
  el.textContent=left>0?'Temps restant · '+Math.floor(left/3600)+' h '+Math.floor(left/60)%60+' min '+left%60+' s':'Invitation expirée';
  if(left<=0)el.parentNode.querySelector('footer').hidden=true;
 }
}
setInterval(()=>{if(box.open)tick76()},1000);
function button(parent,text,fn){const b=add(parent,'button',text);b.type='button';b.onclick=fn;return b}
box.querySelector('header button').onclick=()=>box.close();
function cleanup(){if(!box.open){version++;rows=[];list.replaceChildren()}}box.onclose=cleanup;
function draw(){
 nav.replaceChildren();list.replaceChildren();
 for(const [key,title] of Object.entries(kinds)){
  const n=rows.filter(r=>r.kind===key).length;
  button(nav,title+(n?' · '+n:''),()=>{kind=key;status.textContent='';draw()}).setAttribute('aria-pressed',String(kind===key));
 }
 const visible=rows.filter(r=>r.kind===kind);
 for(const request of [false,true]){
  const group=visible.filter(r=>r.request===request);
  if(!group.length)continue;
  add(list,'h3',request?'Demandes à valider':'Invitations reçues');
  for(const row of group){
   const card=add(list,'article','');
   add(card,'small',kinds[kind]+' · '+(request?'Demande de participation':'À toi de répondre'));
   add(card,'b',row.title||kinds[kind]);
   const when=row.start_at?new Date(row.start_at).toLocaleString('fr-FR',{timeZone:'America/Martinique',dateStyle:'long',timeStyle:'short'}):'Date à préciser';
   add(card,'p',[row.contact&&(!request?'Invitation de ':'')+row.contact,when].filter(Boolean).join(' · '));
   if(!request&&row.expires_at)add(card,'small','').dataset.expiry76=row.expires_at;
   const actions=add(card,'footer','');
   for(const yes of [true,false])button(actions,yes?'Accepter':'Refuser',()=>answer(row,yes));
  }
 }
 tick76();
 if(!visible.length)add(list,'p','Aucune invitation ni demande en attente.');
}
async function answer(row,yes){
 if(busy||!confirm((yes?'Accepter':'Refuser')+(row.request?' la demande de '+row.contact:' l’invitation')+' pour « '+row.title+' » ?'))return;
 const stamp=version,uid=S.session.user.id;
 busy=true;list.inert=true;status.textContent='Enregistrement…';
 try{
  let result;
  if(row.kind==='simple'){
   const args={p_swe_id:row.id,p_accept:yes};
   if(row.request)args.p_global_player_id=row.player;
   result=await sb.rpc(row.request?'decide_community_swe_request':'respond_community_swe_invite',args);
  }else if(row.request){
   result=await sb.rpc('respond_global_player_participation_request',{p_request_id:row.id,p_accept:yes});
  }else{
   const args={p_invite_id:row.id,p_accept:yes};
   const op='respond_global_player_tournament_invite';
   if(yes){
    result=await registerWithCooler(op,args);
   }else result=await sb.rpc(op,args);
  }
  if(result.error)throw result.error;
  if(stamp!==version||uid!==S.session?.user?.id)return;
  rows=rows.filter(x=>x!==row);draw();
  status.textContent=['waitlist','waiting'].includes(result.data?.status)?'Inscription sur liste d’attente.':'Réponse enregistrée.';
  if(typeof loadMyPlayerDashboard==='function'&&S.playerAccountAccess)loadMyPlayerDashboard().catch(console.warn);
  if(row.request&&row.kind!=='simple'&&typeof loadAll==='function')loadAll().catch(console.warn);
  document.getElementById('swePlayerMineRefresh')?.click();
 }catch(e){if(version===stamp)status.textContent=e.message||'Réponse impossible. Réessaie.'}
 finally{busy=false;list.inert=false}
}
async function open(key){
 if(busy||!S.session)return;
 const stamp=++version,uid=S.session.user.id,w=S.workspace?.id;
 kind=key;rows=[];nav.replaceChildren();list.replaceChildren();status.textContent='Chargement…';
 if(!box.open)box.showModal();
 try{
  const {data,error}=await sb.rpc('swe_received_invites_v1',{p_workspace:S.workspace?.role==='admin'?w||null:null});
  if(stamp!==version)return;
  if(S.session?.user?.id!==uid||S.workspace?.id!==w){box.close();return}
  if(error)throw error;
  rows=data||[];status.textContent='';draw();
 }catch{if(stamp===version){status.textContent='Chargement impossible.';button(list,'Réessayer',()=>open(key))}}
}
document.addEventListener('click',e=>{
 const target=e.target.closest('[data-inbox38]');
 if(target)open(target.dataset.inbox38);
});
})();
