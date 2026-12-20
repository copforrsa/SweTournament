(()=>{
'use strict';
const q=new URLSearchParams(location.search);
const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function isSheet(url){
 if(url.origin!==location.origin)return false;
 if(url.pathname==='/live.html')return true;
 if(!['/','/index.html'].includes(url.pathname))return false;
 return ['public','tournament','s','pay','paydesk','paydesk_session','payment_desk','desk'].some(k=>url.searchParams.has(k));
}
function openSheet(value){
 const url=new URL(value,location.href);
 if(!isSheet(url))return false;
 url.searchParams.set('from_app','1');
 if(standalone())location.assign(url.href);
 else window.open(url.href,'_blank','noopener,noreferrer');
 return true;
}
window.SWEAppReturn={open:openSheet};
if(isSheet(new URL(location.href))){
 if(!q.has('embed')&&!q.has('test_tournament')&&!document.body.classList.contains('test-embedded')){
  const bar=document.createElement('nav');bar.id='sweAppReturn98';bar.setAttribute('aria-label','Revenir dans SWÉ');
  const link=document.createElement('a');link.href='/';link.textContent=q.get('from_app')==='1'?'← Retour à l’application':'← Mon espace SWÉ';
  bar.append(link);document.body.prepend(bar);
 }
}else{
 document.addEventListener('click',e=>{
  if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  const link=e.target.closest?.('a[href]');
  if(!link||!link.closest('#main')||link.hasAttribute('download'))return;
  let url;try{url=new URL(link.href,location.href)}catch(_){return}
  if(!isSheet(url))return;
  e.preventDefault();e.stopImmediatePropagation();openSheet(url.href);
 },true);
}
})();
