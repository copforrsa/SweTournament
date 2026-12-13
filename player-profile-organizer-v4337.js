(()=>{
'use strict';
if(window.__SWE_PLAYER_ORGA_4337)return;window.__SWE_PLAYER_ORGA_4337=true;
let panels=null;const E=id=>document.getElementById(id)||panels?.find(p=>p.id===id)||panels?.map(p=>p.querySelector('#'+id)).find(Boolean);function api(){try{return typeof sb!=='undefined'?sb:null}catch(_){return null}}
function firstDebitDate(){const d=new Date();d.setUTCDate(d.getUTCDate()+60);return d.toLocaleDateString('fr-FR',{timeZone:'America/Martinique',day:'numeric',month:'long',year:'numeric'})}

let selection=null,pending=null,busy=false;
const fmt=cents=>(Number(cents)/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
function css(){if(E('swe4337Style'))return;const style=document.createElement('style');style.id='swe4337Style';style.textContent=`
#workspaceSetup .organizer-type-grid{display:none!important}
#workspaceSetup [hidden]{display:none!important}
#swe4337Progress{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:18px 0 24px;padding:0;list-style:none}
#swe4337Progress li{padding:10px 4px;border-top:4px solid #dbe5e1;color:#60736c;font-size:12px;font-weight:750;text-align:center}
#swe4337Progress li.active{border-color:#005f43;color:#005f43}
#swe4337Progress li.done{border-color:#83b9a2;color:#005f43}
#swe4337Review{max-width:660px;margin:0 auto 12px}
#swe4337Review h3{margin:8px 0 16px;font-size:23px}
#swe4337Recap{background:#f5faf7;border:1px solid #d7e8df;border-radius:16px;padding:16px;margin:12px 0}
#swe4337Recap div{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:10px 0;border-bottom:1px solid #dce8e1;font-size:14px}
#swe4337Recap div:last-child{border:0}
#swe4337Recap strong{text-align:right;color:#005f43}
#swe4337Recap .due{font-size:19px}
#swe4337DebitDate{margin:12px 0;padding:12px 14px;border:1px solid #d7e8df;border-radius:12px;background:#f5faf7;color:#25493b;font-size:13px;line-height:1.55}
#swe4337Review label{display:block;font-weight:700}
#swe4337Review input{width:100%;margin-top:7px;min-height:46px}
#swe4337Review .row{display:flex;gap:10px;flex-wrap:wrap}
#swe4337Review #createWorkspace{flex:1 1 240px;min-height:50px;background:#ffcf19!important;color:#07191c!important;font-weight:900}
#swe4337Review #cancelWorkspaceSetup{min-height:44px}
#swe4337Error{margin:10px 0;color:#a52a21;font-size:14px}
#swe4337Secure{font-size:12px;text-align:center;color:#536862;margin:12px 0}
#workspaceSetup #sweOrganizerOffers52,#workspaceSetup .plansSummary{display:none!important}
#swe4337Edit{border:0;background:transparent;color:#005f43;text-decoration:underline;padding:4px 0;font-weight:750}
@media(max-width:600px){#swe4337Progress{gap:5px}#swe4337Progress li{font-size:11px}#swe4337Review .row>button{width:100%}}
`;document.head.append(style)}
function step(number){
 const wrap=E('swe4337Plans'),review=E('swe4337Review'),progress=E('swe4337Progress');if(!wrap||!review||!progress)return;
 const stage=E('swe4337Stage');if(!stage)return;
 const active=number===1?wrap:review;
 if(stage.firstElementChild!==active||stage.children.length!==1)stage.replaceChildren(active);
 wrap.hidden=false;review.hidden=false;
 E('workspaceSetup').dataset.checkoutStep=String(number);
 progress.querySelectorAll('li').forEach((li,i)=>{li.classList.toggle('active',i+1===number);li.classList.toggle('done',i+1<number);if(i+1===number)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current')});
}
function summarize(){
 if(!selection)return;
 E('swe4337ChosenPlan').textContent=selection.name;
 E('swe4337ChosenPeriod').textContent=selection.billing==='annual'?'Annuelle':'Mensuelle';
 E('swe4337ChosenPrice').textContent=fmt(selection.amount)+' / '+(selection.billing==='annual'?'an':'mois');
 E('swe4337FirstDebit').textContent=firstDebitDate();
}
const genericNames=new Set(['','Mon groupe SWÉ','Mon organisation SWÉ']);
function cleanName(value){return typeof value==='string'?value.trim().replace(/\s+/g,' '):''}
function ownerFullName(p){return [cleanName(p?.first_name||p?.given_name),cleanName(p?.last_name||p?.family_name)].filter(Boolean).join(' ')}
function setDefaultGroupName(){
 const input=E('newWorkspace');if(!input||!genericNames.has(input.value.trim()))return;
 let user,profile;try{user=S.session?.user;profile=S.playerDashboard?.profile}catch(_){}
 const metadata=user?.user_metadata||{};
 const name=ownerFullName(profile)||ownerFullName(metadata)||cleanName(metadata.full_name||metadata.name);
 if(name){input.value=('Groupe de SWÉ – '+name).slice(0,120);return}
 // Prefer the actual owner identity rather than a generic group name.
 input.value='';input.placeholder='Groupe de SWÉ – ton prénom et nom';
 const c=api();if(!c?.rpc||!user?.id)return;
 c.rpc('my_player_identity_form_v52').then(({data,error})=>{
  let current;try{current=S.session?.user?.id}catch(_){}
  if(error||current!==user.id||!genericNames.has(input.value.trim()))return;
  const identity=Array.isArray(data)?data[0]:data;
  const owner=ownerFullName(identity)||cleanName(profile?.display_name||profile?.nickname);
  if(owner)input.value=('Groupe de SWÉ – '+owner).slice(0,120);
 }).catch(()=>{});
}
function advance(){
 if(!selection||busy)return;pending=null;summarize();
 setDefaultGroupName();
 E('createWorkspace').disabled=false;step(2);E('swe4337Error').textContent='';E('swe4337Review').scrollIntoView({behavior:'smooth',block:'start'});E('swe4337ReviewTitle').focus({preventScroll:true});
}
function showStart(){organizerPlans();if(!busy){pending=null;step(1)}}
function prepare(code,billing){if(!['standard','pro'].includes(code))return;pending={code,billing:billing==='annual'?'annual':'monthly'};try{localStorage.setItem('swe_selected_offer',code);localStorage.setItem('swe_selected_billing',pending.billing)}catch(_){}const wrap=E('swe4337Plans');if(wrap?.sweSelectOffer)wrap.sweSelectOffer(code,pending.billing==='annual')}
window.SWEOrganizerCheckout={prepare,showStart};
function organizerPlans(){
 const ws=E('workspaceSetup');if(!ws||E('swe4337Plans'))return;
 const nameLabel=E('newWorkspace')?.closest('label'),button=E('createWorkspace'),actions=button?.parentElement;if(!nameLabel||!actions||!window.SWEOffers)return;
 const progress=document.createElement('ol');progress.id='swe4337Progress';progress.setAttribute('aria-label','Étapes de souscription');progress.innerHTML='<li>1. Formule</li><li>2. Récapitulatif</li><li>3. Carte bancaire</li>';
 const wrap=document.createElement('section');wrap.id='swe4337Plans';
 const stage=document.createElement('div');stage.id='swe4337Stage';nameLabel.before(progress,stage);
 const review=document.createElement('section');review.id='swe4337Review';review.innerHTML='<button id="swe4337Edit" type="button">← Modifier ma formule</button><h3 id="swe4337ReviewTitle" tabindex="-1">Dernière étape avant Stripe</h3><div id="swe4337Recap"><div>Formule<strong id="swe4337ChosenPlan"></strong></div><div>Facturation<strong id="swe4337ChosenPeriod"></strong></div><div>Après les 60 jours offerts<strong id="swe4337ChosenPrice"></strong></div><div class="due">À payer aujourd’hui<strong>0,00 €</strong></div></div><div id="swe4337DebitDate">Premier prélèvement prévu le <b id="swe4337FirstDebit"></b>, sauf résiliation avant la fin de l’essai. Ta carte est requise pour activer l’essai.</div><p id="swe4337Error" role="alert"></p>';
 panels=[wrap,review];review.insertBefore(nameLabel,review.querySelector('#swe4337Error'));review.append(actions);
 const secure=document.createElement('p');secure.id='swe4337Secure';secure.textContent='🔒 Carte bancaire sur Stripe · Aucun prélèvement aujourd’hui';review.append(secure);
 E('newWorkspace').maxLength=120;button.type='button';button.textContent='Continuer vers le paiement sécurisé →';button.disabled=true;
 E('swe4337Edit').onclick=()=>{if(!busy){step(1);wrap.scrollIntoView({behavior:'smooth',block:'start'})}};
 step(1);
 window.SWEOffers.mount(wrap,{organizer:true,onSelect:(code,annual)=>{
   const chosen=wrap.querySelector('.offer-card.selected'),amount=Number(wrap.dataset.amount);
   if(!code||!chosen||!Number.isInteger(amount)||amount<=0){selection=null;button.disabled=true;return}
   selection={code,billing:annual?'annual':'monthly',amount,name:chosen.querySelector('h2')?.textContent||code};
   if(pending&&pending.code===selection.code&&pending.billing===selection.billing)advance();
 },onChoose:()=>advance()});
 if(pending)wrap.sweSelectOffer?.(pending.code,pending.billing==='annual');
}
async function startTrialCheckout(e){
 const b=e.target.closest?.('#createWorkspace');if(!b)return;e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
 if(busy||!selection||E('workspaceSetup')?.dataset.checkoutStep!=='2')return;
 const input=E('newWorkspace'),name=input.value.trim(),errorLine=E('swe4337Error');
 if(!name||name.length>120){errorLine.textContent='Indique un nom de groupe valide (120 caractères maximum).';input.focus();return}
 const {code:plan,billing,amount}=selection;busy=true;b.disabled=true;E('swe4337Edit').disabled=true;E('cancelWorkspaceSetup').disabled=true;input.disabled=true;b.textContent='Ouverture de Stripe…';errorLine.textContent='';step(3);
 try{
  const c=api();if(!c?.auth?.getSession)throw new Error('Service de paiement indisponible');
  const {data:authData,error:authError}=await c.auth.getSession();const token=authData?.session?.access_token;if(authError||!token)throw new Error('Session expirée, reconnecte-toi.');
  const response=await fetch('https://fbppesfxkvledwjemwsn.supabase.co/functions/v1/stripe-create-organizer-checkout',{method:'POST',headers:{authorization:'Bearer '+token,apikey:'sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp','content-type':'application/json'},body:JSON.stringify({workspace_name:name,organizer_type:plan==='pro'?'pro':'group',plan,billing_period:billing,trial_days:60,expected_amount_cents:amount})});
  const data=await response.json().catch(()=>null);if(!response.ok)throw new Error(data?.error||'Paiement momentanément indisponible.');if(!data?.url||!data?.intent_id)throw new Error(data?.error||'Lien Stripe indisponible');
  const url=new URL(data.url);if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com')throw new Error('Lien de paiement non valide');
  try{localStorage.setItem('swe_pending_organizer_trial',JSON.stringify({name,plan,billing,intent_id:data.intent_id,created_at:Date.now()}))}catch(_){}
  location.assign(url.href);
 }catch(err){busy=false;b.disabled=false;E('swe4337Edit').disabled=false;E('cancelWorkspaceSetup').disabled=false;input.disabled=false;b.textContent='Continuer vers le paiement sécurisé →';step(2);errorLine.textContent=err?.message||'Paiement momentanément indisponible. Réessaie.'}
}
let recovering=false;async function recoverCheckout(){if(recovering)return;const u=new URL(location.href),state=u.searchParams.get('organizer_checkout'),intent=u.searchParams.get('intent');if(state==='cancelled'){return}if(state!=='success'||!intent)return;recovering=true;const c=api();if(!c){recovering=false;return}if(typeof toast==='function')toast('Validation de ton essai organisateur…');for(let i=0;i<18;i++){try{const {data,error}=await c.rpc('get_my_organizer_checkout_intent',{p_intent_id:intent});if(!error){const row=Array.isArray(data)?data[0]:data;if(row?.status==='active'&&row?.workspace_id){localStorage.setItem('swe_workspace_id',row.workspace_id);localStorage.removeItem('swe_pending_organizer_trial');['organizer_checkout','intent','checkout_session_id'].forEach(k=>u.searchParams.delete(k));history.replaceState({},'',u.pathname+(u.searchParams.toString()?'?'+u.searchParams.toString():'')+u.hash);if(typeof toast==='function')toast('✅ Essai activé • ta CB est enregistrée, aucun prélèvement aujourd’hui.');if(typeof boot==='function'){await boot();if(typeof setView==='function')setView('home')}else location.reload();recovering=false;return}if(row?.status==='incomplete'||row?.status==='canceled')break}}catch(_){ }await new Promise(r=>setTimeout(r,700))}recovering=false;if(typeof toast==='function')toast('Paiement validé, activation en cours. Recharge la page dans quelques secondes.')}
let offerOpened=false;
function openRequestedOffer(){if(offerOpened)return;const u=new URL(location.href);let signed=false;try{signed=!!S.session}catch(_){}let pending=u.searchParams.get('organizer_setup')==='1';try{pending=pending||localStorage.getItem('swe_offer_setup')==='1'}catch(_){}if(signed&&pending&&typeof openOrganizerSetup==='function'){offerOpened=true;let code=u.searchParams.get('offer'),billing=u.searchParams.get('billing');try{localStorage.removeItem('swe_offer_setup');if(u.searchParams.get('organizer_checkout')==='cancelled'){const saved=JSON.parse(localStorage.getItem('swe_pending_organizer_trial')||'null');if(saved){code=saved.plan;billing=saved.billing;if(E('newWorkspace'))E('newWorkspace').value=saved.name||''}localStorage.removeItem('swe_pending_organizer_trial')}}catch(_){}if(typeof window.SWEPlayerHome?.openOffers==='function')window.SWEPlayerHome.openOffers();else openOrganizerSetup(code==='pro'?'pro':'group');if(['standard','pro'].includes(code))prepare(code,billing)}}
function apply(){css();organizerPlans();recoverCheckout();openRequestedOffer()}
document.addEventListener('swe:page-view',openRequestedOffer);

document.addEventListener('click',startTrialCheckout,true);if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(apply,100),{once:true});else setTimeout(apply,50);document.addEventListener('swe:rendered',()=>setTimeout(apply,50));window.addEventListener('pageshow',event=>{if(event.persisted&&busy){busy=false;const b=E('createWorkspace');if(b){b.disabled=false;b.textContent='Continuer vers le paiement sécurisé →';E('swe4337Edit').disabled=false;E('cancelWorkspaceSetup').disabled=false;E('newWorkspace').disabled=false;step(2)}}setTimeout(apply,100)});
})();
