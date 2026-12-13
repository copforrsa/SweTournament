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
 <h3>Qui apporte quoi ?</h3>
 <p>Choisis les articles, puis indique combien de joueurs doivent apporter chacun d’eux.</p>
 <div id="suggestions"></div>
 <button type="button" id="addFood">＋ Ajouter un autre article</button><div id="supplies"></div>
 <details id="transfer"><summary>Proposer un virement · facultatif</summary>
 <label>Montant par joueur (€)<input name="amount" type="number" step="0.01" min="0" max="9999.99" inputmode="decimal" placeholder="Ex. 3,00"></label>
 <label>Lien de la glacière<input name="cooler" type="url" maxlength="2048" placeholder="https://…"></label>
 <p>Revolut, Wero… Sans lien, aucun bouton de virement.<span id="externalWarning" hidden> Un lien externe peut débiter réellement.</span></p></details>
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
  fields.amount.value=d.cents==null?'':d.cents/100;fields.cooler.value=d.cooler||'';
  if((d.taken?.['@pay']||0)>0||(d.transfers||[]).length){fields.amount.readOnly=true;fields.cooler.readOnly=true;const lock=document.createElement('p');lock.textContent='Montant et lien verrouillés : des joueurs ont choisi le virement.';byId('transfer').append(lock)}
  const transfer=byId('transfer'),rows=byId('supplies');
  transfer.open=!!(d.cooler||d.cents);
  transfer.addEventListener('invalid',()=>transfer.open=true,true);
  function add(name='',qty=1,taken=0){
   const row=document.createElement('div');
   row.innerHTML='<input aria-label="Article" placeholder="Ex. 1 paquet de chips" required maxlength="60"><input aria-label="Nombre de joueurs" type="number" min="1" max="99" required><button type="button" aria-label="Retirer cet article">×</button>';
   const [label,num,remove]=row.children;
   label.value=name;num.value=qty;num.min=taken||1;
   remove.disabled=!!taken;label.readOnly=!!taken||!!d.alcohol?.includes(name)||['Bières','Rhum'].includes(name);
   remove.onclick=()=>row.remove();rows.append(row);
   if(!name){
    label.focus();row.scrollIntoView({block:'center'});
    if(d.adult){
     const flag=document.createElement('label');flag.innerHTML='<input type="checkbox"> Boisson alcoolisée · +18 ans';
     row.append(flag);label.maxLength=51;
    }
   }
  }
  for(const [k,v] of Object.entries(d.items||{}))add(k,v,d.taken?.[k]);
  byId('addFood').onclick=()=>add();
  const categories=[['Softs',['Eau','Jus','Sodas']],['À grignoter',['Chips','Fruits','Citron']],['Matériel',['Glaçons','Sacs poubelle']]];
  if(d.adult)categories.push(['Alcool · +18 ans',['Bières','Rhum']]);
  for(const [title,options] of categories){
   const section=document.createElement('section'),heading=document.createElement('b');
   heading.textContent=title;section.append(heading);byId('suggestions').append(section);
   for(const item of options){
    const b=document.createElement('button');b.type='button';b.textContent='+ '+item;
    b.onclick=()=>{
     const row=[...rows.children].find(r=>r.firstChild.value===item);
     if(row)row.children[1].stepUp();else add(item);
    };section.append(b);
   }
  }
  function renderTransfers(data){
   const list=byId('coolerList');if(!list)return;
   list.replaceChildren();
   const heading=document.createElement('h3');heading.textContent='Participations · '+(data.roster||[]).length;list.append(heading);
   for(const r of data.roster||[]){
    const line=document.createElement('p');const name=document.createElement('b');name.textContent=r.player;line.append(name,document.createTextNode(' · '+(r.item==='@pay'?'Virement choisi':r.item||'Présent')));list.append(line);
   }
   const transfers=data.transfers||[];
   const title=document.createElement('h3');title.textContent='Suivi des virements';list.append(title);
   const count=document.createElement('p');const total=transfers.filter(t=>t.status==='received').reduce((n,t)=>n+Number(t.cents||0),0);
   count.textContent=transfers.filter(t=>t.status==='declared').length+' à vérifier · '+(total/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})+' reçus et validés';list.append(count);
   if(!transfers.length){const empty=document.createElement('p');empty.textContent='Aucun virement déclaré pour le moment.';list.append(empty)}
   for(const t of transfers){
    const row=document.createElement('div');row.className='coolerTransferRow';
    const name=document.createElement('b');name.textContent=t.player+' · '+(Number(t.cents)/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
    const ref=document.createElement('p');ref.textContent='Libellé : '+t.reference;
    const state=document.createElement('span');state.className='coolerTransferState '+(t.status==='received'?'received':'declared');state.textContent=t.status==='received'?'✓ Reçu et validé':'Déclaré · à vérifier';
    row.append(name,ref,state);
    if(t.status==='declared'){
     const btn=document.createElement('button');btn.type='button';btn.className='coolerReceive';btn.textContent='Confirmer la réception';
     btn.onclick=async()=>{if(!window.confirm('Confirme uniquement si tu as retrouvé ce virement sur ton compte bancaire : '+t.reference))return;
      btn.disabled=true;
      try{const result=await client.rpc('swe_cooler_receive_transfer',{p_id:id,p_reference:t.reference});if(result.error)throw result.error;
       const fresh=await client.rpc('swe_cooler_manage',{p_id:id});if(fresh.error)throw fresh.error;
       if(dialog.open){renderTransfers(fresh.data);notice.textContent='Réception du virement validée.'}
       document.dispatchEvent(new Event('swe:cooler-updated'));
      }catch(err){notice.textContent=err.message||'Validation impossible.';btn.disabled=false}
     };row.append(btn);
    }
    list.append(row);
   }
  }
  if(d.active)renderTransfers(d);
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
    const settings={cents:fields.amount.value===''?null:Math.round(fields.amount.valueAsNumber*100),items:Object.create(null),cooler:fields.cooler.value.trim()};
    if(settings.cooler&&!settings.cents){transfer.open=true;throw Error('Indique le montant du virement.');}
    for(const row of rows.children){
     const value=row.firstChild.value.trim();
     const key=value&&row.querySelector('input:checked')?'Alcool · '+value:value;
     if(!key||key==='@pay'||Object.hasOwn(settings.items,key))throw Error('Donne un nom différent à chaque article.');
     settings.items[key]=row.children[1].valueAsNumber;
    }
    const saved=await client.rpc('swe_cooler_manage',{p_id:id,p_settings:settings});
    if(saved.error)throw saved.error;
    if(!saved.data.active){
     const result=await checkout(false);
     if(result.url&&new URL(result.url).origin==='https://checkout.stripe.com'){location.assign(result.url);return}
     if(!result.active)throw Error('Confirmation en attente. Réouvre le volet dans Mes SWÉ.');
    }
    notice.scrollIntoView({block:'nearest'});
    notice.textContent='3ᵉ mitan activée · Invitation mise à jour.';
    submit.textContent='Enregistrer les modifications';
    if(dialog.open)byId('coolerOffer').textContent='Option activée pour ce match.';
    document.dispatchEvent(new Event('swe:cooler-updated'));
    if(dialog.open)dialog.close();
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
