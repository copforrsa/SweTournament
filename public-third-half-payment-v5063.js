(()=>{
'use strict';
if(window.__SWE_PUBLIC_THIRD_HALF_PAYMENT_5063)return;
window.__SWE_PUBLIC_THIRD_HALF_PAYMENT_5063=true;

const E=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[char]));

function context(){return window.swePageViewContext||null;}
function client(){try{return typeof sb!=='undefined'?sb:null;}catch(_){return null;}}
function remove(){E('publicThirdHalfPaymentLink5063')?.remove();}
function insertCard(data){
  if(!data?.payment_link_ready||!data?.payment_link){remove();return;}
  const target=E('publicPaymentBox')||E('publicParticipationActions')||E('publicRegistration');
  if(!target)return;
  const provider=String(data.provider||'Paiement').trim();
  const amount=Number(data.suggested_amount_cents||0);
  const amountText=amount>0?'Participation conseillée : <b>'+esc((amount/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'}))+'</b>.':'Participation libre.';
  const key=JSON.stringify([provider,amount,data.payment_link]);
  if(E('publicThirdHalfPaymentLink5063')?.dataset.key===key)return;
  remove();
  const card=document.createElement('section');
  card.dataset.key=key;
  card.id='publicThirdHalfPaymentLink5063';
  card.className='player swe-third-half-payment-card';
  card.style.cssText='margin-top:12px;background:linear-gradient(135deg,#ecfdf5,#eff6ff);border:1px solid #86efac;padding:14px;border-radius:14px';
  card.innerHTML='<div style="display:flex;gap:10px;align-items:flex-start"><span aria-hidden="true" style="font-size:24px">🧊</span><div style="min-width:0;flex:1"><b>Participation à la Glacière</b><div class="muted" style="margin-top:4px;line-height:1.55">'+esc(provider)+' · '+amountText+'</div><a href="'+esc(data.payment_link)+'" target="_blank" rel="noopener noreferrer" class="primary" style="display:inline-block;margin-top:10px;text-decoration:none">Ouvrir le lien '+esc(provider)+' ↗</a></div></div>';
  target.after(card);
}
let cached=null;
window.sweLoadPublicCoolerPayment=function(token,id,{refresh=false}={}){
  const key=token+'|'+id;
  if(cached?.key===key && (!refresh||cached.pending))return cached.result;
  const state={key,pending:true};
  cached=state;
  state.result=(async()=>{
    try{
      const response=await client().rpc('get_public_third_half_registration_v2',{p_token:token,p_tournament_id:id});
      if(cached===state){
        if(response.error){cached=null;}
        else{state.data=response.data;insertCard(state.data);}
      }
      return response;
    }catch(error){if(cached===state)cached=null;throw error;}
    finally{state.pending=false;}
  })();
  return state.result;
};
document.addEventListener('swe:public-page-ready',()=>{
  const page=context();
  if(page?.page!=='registration'||!page.id||!page.token||!client())return;
  window.sweLoadPublicCoolerPayment(page.token,page.id).then(({data,error})=>{if(!error)insertCard(data);}).catch(()=>{});
});
})();
