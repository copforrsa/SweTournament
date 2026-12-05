(()=>{
'use strict';
if(window.__SWE_4282_PARTNER_BOOKING)return;window.__SWE_4282_PARTNER_BOOKING=true;
const E=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));
function ids(){
  const page=window.__swePublicCompositionContext;
  return {token:page?.token,tid:page?.tournament?.id};
}
let cacheKey='',cacheData=null,busy=false;
async function loadInfo(){if(typeof sb==='undefined')return null;const x=ids();if(!x.token||!x.tid)return null;const k=x.token+'|'+x.tid;if(cacheKey===k&&cacheData)return cacheData;const r=await sb.rpc('public_get_swe_partner_price_advantage_v1',{p_token:x.token,p_tournament_id:x.tid});if(r.error)return null;cacheKey=k;cacheData=r.data||null;return cacheData}
async function inject(){if(!window.__swePublicCompositionContext?.tournament||busy)return;const pay=E('publicPaymentBox');if(!pay)return;busy=true;try{const d=await loadInfo();document.getElementById('swePartnerAdvantage4282')?.remove();if(!d?.partner||d.plan!=='partner')return;const b=document.createElement('div');b.id='swePartnerAdvantage4282';b.style.cssText='margin:0 0 10px;padding:12px 13px;border-radius:14px;border:1px solid #bfe5ce;background:#f0fdf4;color:#14532d;line-height:1.45';b.innerHTML=(d.is_better_price?'<b>💚 Tarif SWÉ avantageux</b><div style="font-size:13px;margin-top:3px">En réglant sur SWÉ Tournament, tu bénéficies d’un tarif réservé aux membres SWÉ, plus avantageux que le tarif habituel du complexe.</div>':'<b>🏟️ Réservation via SWÉ Tournament</b><div style="font-size:13px;margin-top:3px">Ce Swé utilise un créneau partenaire du complexe.</div>')+'<div style="font-size:12px;margin-top:5px;color:#3f6b51">Dès le premier paiement en ligne validé, le créneau est confirmé et bloqué pour le Swé.</div>';pay.insertAdjacentElement('beforebegin',b)}finally{busy=false}}
document.addEventListener('swe:public-page-ready',inject);
document.addEventListener('swe:public-roster-updated',inject);
document.addEventListener('change',event=>{if(event.target.id==='publicPlayerSelect')inject();});
if(window.__swePublicCompositionContext)inject();
})();