(()=>{
'use strict';
const byId=id=>document.getElementById(id);
let busy=false;
async function openCooler(id,client,verify=false){
 if(busy||byId('coolerEditor')?.open)return;
 const dialog=document.createElement('dialog');dialog.id='coolerEditor';
 dialog.innerHTML=`<form><div class="coolerHero"><button type="button" class="coolerClose" aria-label="Fermer">×</button>
 <small>ESPACE ORGANISATEUR</small><h2>Ma 3ᵉ mitan</h2><strong id="coolerMatch"></strong></div>
 <p role="status" id="coolerNotice">Chargement…</p>
 <div id="coolerContent" hidden>
 <p id="coolerOffer"></p>
 <details id="coolerTest" hidden><summary>Carte de test Stripe · Aucun débit</summary>
 Visa <b>4242 4242 4242 4242</b><br>Expiration <b>12/34</b> · CVC <b>123</b></details>
 <h3>La glacière</h3>
 <label>Montant par joueur (€)<input name="amount" type="number" step="0.01" min="0" max="9999.99" inputmode="decimal" placeholder="Ex. 3,00"></label>
 <label>Lien de la glacière · facultatif<input name="cooler" type="url" maxlength="2048" placeholder="https://…"></label>
 <p>Utilise un lien Revolut, Wero ou autre du même montant.</p>
 <label>Lien du match · facultatif<input name="match" type="url" maxlength="2048" placeholder="https://…"></label>
 <p>Un lien distinct par règlement. Sans lien, règlement sur place et aucun bouton de paiement.<span id="externalWarning" hidden> Les liens externes peuvent débiter réellement.</span></p>
 <div id="coolerList"></div>
 <button type="submit" class="coolerPrimary"></button></div></form>`;
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
 const form=dialog.querySelector('form'),fields=form.elements,notice=byId('coolerNotice'),submit=form.querySelector('[type=submit]');
 form.querySelector('.coolerClose').onclick=()=>dialog.close();
 let testMode=false;
 async function checkout(check){
  const r=await client.functions.invoke('stripe-swe-cooler',{body:{id,verify:check,expectedTest:testMode}});
  if(r.error)throw Error('Paiement indisponible. Réessaie depuis Mes SWÉ.');
  return r.data;
 }
 try{

  const {data:d,error}=await client.rpc('swe_cooler_manage',{p_id:id});
  if(!dialog.open)return;
  if(error)throw error;
  const state=!d.included&&!d.active?await checkout(true):{};
  if(!dialog.open)return;
  if(state.active)d.active=true;
  testMode=!!(state.test||d.test);
  byId('coolerTest').hidden=!testMode||d.active;
  byId('externalWarning').hidden=!testMode;
  const blocked=state.unavailable||state.pending;
  notice.textContent=state.unavailable?'Le paiement de 1,50 € est temporairement indisponible. Aucun débit.':verify&&!d.active?'Paiement en attente de confirmation. Réouvre ce volet dans quelques instants.':'';
  byId('coolerMatch').textContent=d.title;
  byId('coolerOffer').textContent=d.active?(testMode?'✓ Test validé · 3ᵉ mitan activée':'Option activée pour ce match.'):d.included?'Inclus dans ton abonnement.':'1,50 € · À ta charge pour ce SWÉ, sans abonnement.';
  fields.amount.value=d.cents==null?'':d.cents/100;fields.match.value=d.match||'';fields.cooler.value=d.cooler||'';
  if(d.active)byId('coolerList').textContent='Participants à la glacière ('+d.names.length+') · '+(d.names.join(', ')||'Aucune confirmation')+'. Les paiements externes sont à vérifier auprès de ton prestataire.';
  submit.textContent=d.active?'Enregistrer les modifications':d.included?'Activer la 3ᵉ mitan':testMode?'Tester le paiement · 1,50 € →':'Activer et payer 1,50 € →';
  if(blocked){
   submit.disabled=true;submit.textContent=state.pending?'Paiement en attente':'Paiement indisponible';
   for(const input of form.querySelectorAll('input'))input.disabled=true;
  }
  byId('coolerContent').hidden=false;
  form.onsubmit=async e=>{
   e.preventDefault();if(busy||blocked)return;
   busy=true;submit.disabled=true;notice.textContent='Enregistrement…';
   try{
    const settings={cents:fields.amount.value===''?null:Math.round(fields.amount.valueAsNumber*100),match:fields.match.value.trim(),cooler:fields.cooler.value.trim()};
    if(settings.cooler&&!settings.cents)throw Error('Indique le montant du lien de la glacière.');
    if(settings.cooler&&settings.cooler===settings.match)throw Error('Les deux liens doivent être différents.');
    const saved=await client.rpc('swe_cooler_manage',{p_id:id,p_settings:settings});
    if(saved.error)throw saved.error;
    if(!saved.data.active){
     const result=await checkout(false);
     if(result.url&&new URL(result.url).origin==='https://checkout.stripe.com'){location.assign(result.url);return}
     if(!result.active)throw Error('Confirmation en attente. Réouvre le volet dans Mes SWÉ.');
    }
    notice.textContent='3ᵉ mitan activée · Invitation mise à jour.';
    submit.textContent='Enregistrer les modifications';
    if(dialog.open)byId('coolerOffer').textContent='Option activée pour ce match.';
    document.dispatchEvent(new Event('swe:cooler-updated'));
   }catch(err){notice.textContent=err.message;notice.scrollIntoView({block:'nearest'})}
   finally{submit.disabled=false;busy=false}
  };
 }catch(e){notice.textContent=e.message}
}
window.sweCooler=openCooler;
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-manage-cooler]');
 if(button)openCooler(button.dataset.manageCooler,sb);
});
const params=new URLSearchParams(location.search),id=params.get('cooler');
if(id&&/^[a-f0-9-]{36}$/i.test(id)){
 let opened=false;
 const resume=()=>{
  if(opened||typeof S==='undefined'||!S?.session?.user?.id)return;
  opened=true;const u=new URL(location.href);u.searchParams.delete('cooler');u.searchParams.delete('result');history.replaceState(history.state,'',u);
  openCooler(id,sb,params.get('result')==='success');
 };
 window.addEventListener('load',resume);document.addEventListener('swe:rendered',resume);document.addEventListener('swe:page-view',resume);resume();
}
})();
