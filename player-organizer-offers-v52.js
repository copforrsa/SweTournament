/* Offer comparison before launching a player's organizer workspace. */
(()=>{
 'use strict';
 const E=id=>document.getElementById(id);
 let selected='standard',billing='monthly';
 function mount(){
  const view=E('view-myplayer');
  if(!view)return;
  let card=E('sweOrganizerOffers52');
  if(!card){
   card=document.createElement('section');
   card.id='sweOrganizerOffers52';
   card.className='card';
   card.dataset.playerSections='organizer';
   card.style.setProperty('--player-order','1');
   card.innerHTML=`
    <div class="plansBanner"><strong>SWÉ ORGANISATEUR</strong>
     <h1>Crée ton espace organisateur</h1>
     <p>Choisis ta formule pour gérer ton groupe, tes tournois et tes classements.</p>
    </div>
    <div id="sweOrganizerCatalog52"></div>
    <div class="plansSummary">
     <div><b id="sweOrganizerOfferStatus52" role="status">Chargement des formules…</b>
     <p class="swe-organizer-disclaimer">Tu pourras vérifier ton choix avant de souscrire. Aucun paiement à cette étape.</p></div>
     <button type="button" class="primary" id="sweOrganizerContinue52" disabled>Continuer →</button>
    </div>`;
   view.append(card);
   E('sweOrganizerContinue52').onclick=()=>{
     try{localStorage.setItem('swe_selected_offer',selected);localStorage.setItem('swe_selected_billing',billing)}catch(_){}
     if(typeof window.SWEPlayerHome?.openOffers==='function'){window.SWEOrganizerCheckout?.prepare(selected,billing);window.SWEPlayerHome.openOffers();}
     else E('becomeOrganizer')?.click();
   };
  }
  card.classList.toggle('swe-player-filtered',view.dataset.playerPanel!=='organizer');
  const catalog=E('sweOrganizerCatalog52');
  if(!catalog.dataset.offerMounted){
    if(typeof window.SWEOffers?.mount==='function'){
      window.SWEOffers.mount(catalog,{organizer:true,onSelect:(code,annual)=>{
       if(code)selected=code;
       billing=annual?'annual':'monthly';
       const line=E('sweOrganizerOfferStatus52');
       const choice=catalog.querySelector('.offer-card.selected');
       const name=choice?.querySelector('h2')?.textContent;
       const price=choice?.querySelector('.offer-price')?.textContent;
       E('sweOrganizerContinue52').disabled=!code||!choice;
       line.textContent=code&&choice?name+' · '+price:'Sélectionne une formule pour continuer.';
       for(const icon of catalog.querySelectorAll('.offer-icon')){
        const symbol=icon.closest('.offer-card').classList.contains('featured')
          ? '<circle cx="9" cy="8" r="4"/><path d="M2 21v-2a7 7 0 0 1 14 0v2M16 4a4 4 0 0 1 0 8q6 1 6 8"/>'
          : '<path d="M5 17 2 6l6 5 4-8 4 8 6-5-3 11zM6 21h12"/>';
        icon.innerHTML='<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+symbol+'</svg>';
       }
      }});
    }else catalog.textContent='Catalogue temporairement indisponible. Réessaie après actualisation.';
  }
 }
 document.addEventListener('swe:rendered',mount);
 document.addEventListener('swe:page-view',mount);
 window.addEventListener('pageshow',mount);
 window.SWEOrganizerOffers52={mount};
})();