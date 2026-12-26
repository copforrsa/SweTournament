/* Keep the third-half contribution summary visible when registration is closed. */
(()=>{
  'use strict';
  const labels={cooler:'Une glacière',ice:'Des glaçons',beer:'Bières',beers:'Bières',beers_5:'5 bières',beers_3:'3 bières',beers_6:'6 bières',beers_12:'12 bières',ti_punch:'Du ti-punch',fruits:'Des fruits',cups:'Des gobelets',soft_drinks:'Des boissons sans alcool',snacks:'Des amuse-gueules',other:'Un autre apport'};
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const money=value=>(Math.max(0,Number(value)||0)/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
  // Amount announced on the registration remains distinct from money received.
  function paymentStatus(item,collector){
    const total=Math.max(0,Number(item.contribution_amount_cents)||0);
    const confirmed=Math.min(total,Math.max(0,Number(item.confirmed_cents)||0));
    const pending=Math.min(total-confirmed,Math.max(0,Number(item.onsite_pending_cents)||0));
    if(pending>0){
      const instruction=collector?'À remettre à '+collector:'À remettre sur place';
      if(pending===total)return ' · '+instruction;
      const parts=[];
      if(confirmed>0)parts.push(money(confirmed)+' validés');
      parts.push(money(pending)+' '+instruction.charAt(0).toLocaleLowerCase('fr-FR')+instruction.slice(1));
      if(total>confirmed+pending)parts.push(money(total-confirmed-pending)+' annoncés');
      return ' · '+parts.join(' · ');
    }
    return confirmed>=total&&confirmed>0?' · ✓ Validé':confirmed>0?' · dont '+money(confirmed)+' validés':' · annoncé (non confirmé)';
  }
  window.swePublicDonorStatus114=paymentStatus;
  // Separate the amount from the status so even narrow screens keep both legible.
  function paymentMarkup(item,collector,align='right'){
    const status=paymentStatus(item,collector).replace(/^ · /,'');
    const total=Math.max(0,Number(item.contribution_amount_cents)||0);
    const confirmed=Math.min(total,Math.max(0,Number(item.confirmed_cents)||0));
    const paid=total>0&&confirmed>=total;
    const pending=Number(item.onsite_pending_cents)>0&&!paid;
    const colors=paid?['#e6f4ec','#116044']:pending?['#fff2d6','#80520b']:['#edf2f5','#425967'];
    return '<span style="display:flex;flex-direction:column;align-items:'+(align==='left'?'flex-start':'flex-end')+';gap:4px;min-width:0;max-width:100%;text-align:'+align+'"><span data-donor-amount style="font-size:1rem;font-weight:800;line-height:1.25;color:#103d39;font-variant-numeric:tabular-nums;white-space:nowrap">'+esc(money(total))+'</span><span data-donor-status="'+(paid?'paid':pending?'onsite':'announced')+'" style="display:inline-block;max-width:100%;box-sizing:border-box;padding:4px 8px;border-radius:8px;background:'+colors[0]+';color:'+colors[1]+';font-size:.76rem;font-weight:600;line-height:1.35;overflow-wrap:anywhere;white-space:normal">'+esc(status)+'</span></span>';
  }
  window.swePublicDonorPaymentMarkup115=paymentMarkup;
  let lastKey='';

  function render(data){
    const card=document.getElementById('publicThirdHalfDonorCard');
    const host=document.getElementById('publicCoolerDonors');
    if(!card||!host)return false;
    const contributions=Array.isArray(data?.contributions)?data.contributions:[];
    const pool=Math.max(0,Number(data?.money_pool_cents)||0);
    const material=contributions.filter(item=>item.contribution_mode==='supplies').length;
    const signature=JSON.stringify([pool,data?.money_donor_count,data?.onsite_collector_name,contributions]);
    if(signature===lastKey&&host.querySelector('[data-donor-summary]'))return true;
    lastKey=signature;
    const row=item=>'<div data-donor-row style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;padding:12px 0;border-top:1px solid #e4edf4"><span style="flex:1 1 4.5rem;min-width:0;font-size:.94rem;font-weight:700;line-height:1.4;color:#163d3a;overflow-wrap:anywhere">'+esc(item.player_name||'Joueur')+'</span><span style="flex:0 1 auto;min-width:0;max-width:100%;margin-left:auto;text-align:right">'+(item.contribution_mode==='money'?paymentMarkup(item,data?.onsite_collector_name):'<span style="font-size:.9rem;font-weight:600;color:#164e43;overflow-wrap:anywhere">🎒 '+esc(labels[item.contribution_item]||'Apport matériel')+'</span>')+'</span></div>';
    const preview=contributions.slice(0,4).map(row).join('');
    const more=contributions.length>4?'<details style="margin-top:4px"><summary style="cursor:pointer;font-weight:700">Voir les '+(contributions.length-4)+' autres participations</summary><div style="margin-top:6px">'+contributions.slice(4).map(row).join('')+'</div></details>':'';
    const intro=card.querySelector('p.muted'); if(intro)intro.remove();
    const expanded=host.querySelector('details')?.open;
    host.innerHTML='<div data-donor-summary style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0"><div style="padding:12px;border-radius:12px;background:#ecfdf5"><small style="display:block;color:#41736a;font-weight:700">CAGNOTTE ANNONCÉE</small><b style="font-size:1.25rem;color:#065f46">'+money(pool)+'</b><small style="display:block;color:#41736a">'+Number(data?.money_donor_count||0)+' participation'+(Number(data?.money_donor_count||0)>1?'s':'')+' financière'+(Number(data?.money_donor_count||0)>1?'s':'')+'</small></div><div style="padding:12px;border-radius:12px;background:#eff6ff"><small style="display:block;color:#486581;font-weight:700">APPORTS MATÉRIELS</small><b style="font-size:1.25rem;color:#1d4ed8">'+material+'</b><small style="display:block;color:#486581">déjà prévus par le groupe</small></div></div>'+(contributions.length?'<div><b>Participations à la glacière</b>'+preview+more+'</div>':'<p class="muted">Aucune participation n’a encore été annoncée.</p>');
    if(expanded&&host.querySelector('details'))host.querySelector('details').open=true;
    return true;
  }

  window.sweRenderPublicDonors=render;
  const initial=document.getElementById('publicCoolerDonors')?.sweDonorSummary;
  if(initial)render(initial);
})();
