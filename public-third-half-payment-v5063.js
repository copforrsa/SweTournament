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
function insertLogistics(data){
  const old=E('publicThirdHalfLogistics102');
  if(!data?.enabled){old?.remove();return;}
  const phase=E('registrationPhaseCard'), cardAnchor=E('publicRegistrationCard'), hero=E('registrationHero');
  if(!phase&&!cardAnchor&&!hero)return;
  const tasks=Array.isArray(data.logistics_tasks)?data.logistics_tasks:[];
  const name=key=>tasks.find(t=>t.key===key)?.player_name||'À définir';
  const values=[['🧊','Glacière',name('cooler')],['❄️','Glaçons',name('ice')]];
  const key=JSON.stringify(values);
  if(old?.dataset.key===key&&old.isConnected)return;
  old?.remove();
  const card=document.createElement('section');card.id='publicThirdHalfLogistics102';card.dataset.key=key;
  card.className='sp-card player';
  card.style.cssText='margin:12px 0;padding:16px;border:1px solid #b9ded0;border-radius:14px;background:#eef8f3;color:#123b32;';
  card.setAttribute('aria-label','Organisation de la 3e mi-temps');
  const title=document.createElement('h3');title.textContent='3e mi-temps · Organisation';title.style.cssText='margin:0 0 10px;font-size:16px;color:#073d2f;font-weight:800;';
  const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr));gap:10px;';
  for(const [icon,label,person] of values){
    const row=document.createElement('div');row.style.cssText='display:flex;gap:9px;align-items:center;min-width:0;background:#fff;border-radius:10px;border:1px solid #d5e8df;padding:10px;';
    const emoji=document.createElement('span');emoji.textContent=icon;emoji.style.fontSize='22px';emoji.setAttribute('aria-hidden','true');
    const text=document.createElement('div');text.style.cssText='min-width:0;overflow-wrap:anywhere;';
    const caption=document.createElement('div');caption.style.cssText='font-size:12px;color:#42675c;';caption.textContent=label;
    const value=document.createElement('strong');value.textContent=person;value.style.color='#063b2d';
    text.append(caption,value);row.append(emoji,text);grid.append(row);
  }
  card.append(title,grid);
  if(phase)phase.after(card);else if(cardAnchor)cardAnchor.before(card);else hero.after(card);
}
function insertCard(data){
  insertLogistics(data);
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
