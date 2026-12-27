/* QA-only responsive viewport for a published SWÉ Live link. */
(() => {
 'use strict';
 const params=new URLSearchParams(location.search),code=params.get('s')||'';
 const frame=document.getElementById('preview'),info=document.getElementById('previewStatus');
 const buttons=[...document.querySelectorAll('[data-size]')];
 if(!/^[A-Za-z0-9]{5,24}$/.test(code)){info.textContent='Ajouter le code du lien Live au paramètre s.';frame.hidden=true;return;}
 const resize=button=>{
  const [width,height]=button.dataset.size.split(',').map(Number);
  frame.width=width;frame.height=height;
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
 };
 buttons.forEach(b=>b.addEventListener('click',()=>resize(b)));
 resize(buttons[1]);
 frame.src='../live.html?s='+encodeURIComponent(code);
})();
