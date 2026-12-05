/* Adds a deliberate consent choice to the existing public team builder. */
(()=>{
  'use strict';
  function installChoices(){
    document.querySelectorAll('[data-team-mate]').forEach(mate=>{
      const id=mate.dataset.teamMate;
      const row=mate.closest('label');
      if(!row||mate.disabled||document.querySelector('[data-team-consent="'+id+'"]'))return;
      const consent=document.createElement('div');
      consent.style.cssText='display:none;margin:5px 0 2px 28px;font-size:.88rem;color:#31506f';
      consent.innerHTML='<label style="display:block;margin:6px 0"><input type="radio" name="team-consent-'+id+'" data-team-consent="'+id+'" style="width:auto" disabled> ✅ J’ai son accord : l’ajouter directement</label><label style="display:block;margin:6px 0"><input type="radio" name="team-consent-'+id+'" data-team-pending="'+id+'" style="width:auto" checked disabled> ⏳ Je n’ai pas son accord : lui demander de confirmer</label>';
      row.after(consent);
      const sync=()=>{consent.style.display=mate.checked&&!row.hidden?'block':'none';consent.querySelectorAll('input').forEach(input=>input.disabled=!mate.checked);if(!mate.checked)consent.querySelector('[data-team-pending]').checked=true;};mate.addEventListener('change',sync);sync();
    });
  }
  document.addEventListener('swe:team-mates-rendered',installChoices);

  installChoices();
})();
