/* Requests visible on organizer home; existing server RPCs enforce workspace admin rights. */
(()=>{
'use strict';
let pending=false,stamp=0,lastScope='';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
async function render(force=false){
 let s;try{s=S}catch(_){return}
 const root=document.getElementById('view-home');
 if(!root||!s?.session||!s?.workspace?.id||s.workspace.role!=='admin'||s.publicMode){document.getElementById('sweOrganizerRequests')?.remove();return}
 if(!root.classList.contains('active')||document.hidden)return;
 const workspace=s.workspace.id,user=s.session.user.id,scope=user+':'+workspace;
 if(pending||!navigator.onLine)return;
 const shared=s.playerRequestsRead;
 const fresh=shared?.workspace===workspace&&shared.user===user&&Date.now()-shared.at<60000;
 if(scope===lastScope&&!force&&Date.now()-stamp<60000&&(!fresh||shared.at<=stamp))return;
 pending=true;stamp=Date.now();lastScope=scope;
 try{
  let data=s.playerRequests||[];
  if(!fresh){
   const result=await sb.rpc('list_workspace_player_requests',{p_workspace_id:workspace});
   if(result.error)throw result.error;
   if(s.workspace?.id!==workspace||s.session?.user?.id!==user)return;
   data=result.data||[];s.playerRequests=data;s.playerRequestsRead={workspace,user,at:stamp};
  }
  const rows=(Array.isArray(data)?data:[]).filter(x=>x.status==='pending');
  let box=document.getElementById('sweOrganizerRequests');
  // Empty requests never take up dashboard space.
  if(!rows.length){box?.remove();window.SWERefreshHomeActionCenter?.();return}
  const center=document.getElementById('homeActionCenter')||root;
  if(!box){box=document.createElement('section');box.id='sweOrganizerRequests';box.className='card';center.append(box)}
  else if(box.parentElement!==center)center.append(box);
  box.replaceChildren();
  const title=document.createElement('h2');title.className='sectiontitle';title.textContent='🙋 Demandes de participation à valider ('+rows.length+')';box.append(title);
  const intro=document.createElement('p');intro.textContent='Joueurs SWÉ extérieurs au groupe. Une acceptation crée leur inscription au tournoi, sous réserve des règles de places et de paiement.';box.append(intro);
  window.SWERefreshHomeActionCenter?.();
  for(const r of rows){
    const item=document.createElement('article');item.className='swe-organizer-request';item.dataset.overviewTour=r.tournament_id;
    const top=document.createElement('div');top.className='swe-request-top';
    const avatar=document.createElement('div');avatar.className='swe-request-avatar';avatar.textContent=String(r.display_name||'J').trim().charAt(0).toUpperCase();
    const content=document.createElement('div');content.className='swe-request-main';
    const headline=document.createElement('div');headline.className='swe-request-headline';
    const heading=document.createElement('h3');heading.textContent=r.display_name||'Joueur';
    const role=document.createElement('span');role.className='swe-request-role';role.textContent='Joueur extérieur';headline.append(heading,role);
    const details=document.createElement('div');details.className='swe-request-meta';
    const tour=document.createElement('p');tour.className='swe-request-tournament';tour.textContent=r.tournament_name||'Tournoi SWÉ';
    if(r.tournament_date){const d=document.createElement('span');d.className='swe-request-chip';d.textContent='📅 '+new Date(String(r.tournament_date)+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});details.append(d)}
    if(r.start_time){const time=document.createElement('span');time.className='swe-request-chip';time.textContent='⏰ '+String(r.start_time).slice(0,5);details.append(time)}
    content.append(headline,tour,details);top.append(avatar,content);
    const message=document.createElement('div');message.className='swe-request-message';
    const messageTitle=document.createElement('strong');messageTitle.textContent='MESSAGE DU JOUEUR';
    const messageBody=document.createElement('p');messageBody.textContent=r.message||'Aucun message du joueur';message.append(messageTitle,messageBody);
    const action=document.createElement('div');action.className='swe-organizer-request-actions';
    const feedback=document.createElement('span');feedback.setAttribute('role','status');
    for(const [accept,label] of [[true,'✅ Accepter'],[false,'Refuser']]){
      const btn=document.createElement('button');btn.type='button';btn.textContent=label;if(accept)btn.className='primary';
      btn.onclick=async()=>{if(!confirm((accept?'Accepter':'Refuser')+' la demande de '+r.display_name+' ?'))return;
       action.querySelectorAll('button').forEach(b=>b.disabled=true);
       const {data:result,error}=await sb.rpc('respond_global_player_participation_request',{p_request_id:r.request_id,p_accept:accept});
       if(error){feedback.textContent=error.message;action.querySelectorAll('button').forEach(b=>b.disabled=false);return}
       feedback.textContent=accept?(result?.payment_required?'Acceptée — paiement du joueur en attente':'Demande acceptée — inscription créée'):'Demande refusée';
       stamp=0;s.playerRequestsRead=null;
       s.playerRequests=(s.playerRequests||[]).filter(x=>x.request_id!==r.request_id);item.remove();document.dispatchEvent(new Event('swe:overview-update'));
       if(!box.querySelector('.swe-organizer-request'))box.remove();
       window.SWERefreshHomeActionCenter?.();
      };action.append(btn);
    }
    action.append(feedback);item.append(top,message,action);box.append(item);
  }
 }catch(e){console.warn('Organizer pending SWÉ requests',e)}
 finally{pending=false}
}
document.addEventListener('DOMContentLoaded',()=>render(true));
document.addEventListener('swe:rendered',()=>render());
document.addEventListener('swe:page-view',()=>render());
document.addEventListener('swe:requests-refresh',()=>render(true));
window.addEventListener('pageshow',()=>render(true));
setInterval(()=>{if(document.visibilityState==='visible')render()},60000);
})();
