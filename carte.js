const address=document.getElementById('address');
SWELocationPicker.mount(document.getElementById('picker'),{address});
address.value='Rue Victor Hugo, 97200 Fort-de-France';
const results=document.querySelector(".swe-location-results");
const initial=new MutationObserver(()=>{if(results.firstChild){initial.disconnect();if(results.firstChild.textContent===address.value)results.firstChild.click()}});
initial.observe(results,{childList:true});
address.dispatchEvent(new Event('input'));
document.querySelector('.locReview button').onclick=()=>{document.querySelector('.locReview [role=status]').textContent='Repère vérifié. Aucun lieu enregistré.'};
