'use strict';
(()=>{
let uid='', groups=[], checkedAt=0, pending=false, generation=0;
function state(){try{return S}catch{return null}}
function removeLinks(){document.querySelectorAll('[data-swe-fund-link]').forEach(x=>x.remove());}
function draw(){
 const s=state();
 if(!s?.session?.user||s.publicMode||s.session.user.id!==uid){removeLinks();return;}
 const current=groups.find(g=>g.id===s.workspace?.id);
 const targets=[['mnMain',current],['swePlayerNav',current||groups[0]]];
 for(const [id,g] of targets){
   const el=document.getElementById(id);if(!el)continue;
   const old=el.querySelector('[data-swe-fund-link]');
   if(!g){old?.remove();continue;}
   if(old?.dataset.sweFundLink===g.id+':'+g.admin)continue;
   old?.remove();
   const tab=document.createElement('button');tab.type='button';tab.dataset.sweFundLink=g.id+':'+g.admin;tab.className='swe-fund-tab';
   tab.textContent='Caisse';tab.title='Participations & packs saison · espace privé';tab.onclick=()=>{location.href='./participations.html?workspace='+encodeURIComponent(g.id)};el.append(tab);
 }
 // Any obsolete home cards cached by older builds must not remain visible.
 for(const el of document.querySelectorAll('[data-swe-fund-link]'))if(!el.closest('#mnMain,#swePlayerNav'))el.remove();
}
async function refresh(force=false){
 const s=state(),next=s?.publicMode?'':s?.session?.user?.id||'';
 if(next!==uid){uid=next;generation++;groups=[];checkedAt=0;pending=false;removeLinks();}
 if(!next){removeLinks();return;}
 if(pending||(!force&&Date.now()-checkedAt<60000)){draw();return;}
 const token=generation;pending=true;
 try{
  const {data,error}=await sb.rpc('swe_fund_groups');
  if(token!==generation||state()?.session?.user?.id!==next||state()?.publicMode)return;
  groups=!error&&Array.isArray(data)?data:[];checkedAt=Date.now();draw();
 }catch{if(token===generation){groups=[];checkedAt=Date.now();removeLinks();}}
 finally{if(token===generation)pending=false;}
}
document.addEventListener('swe:rendered',()=>refresh());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh(true)});
window.addEventListener('pageshow',()=>refresh(true));
window.addEventListener('load',()=>refresh());
let viewTimer=0;
new MutationObserver(()=>{clearTimeout(viewTimer);viewTimer=setTimeout(()=>{if(state()?.session?.user)refresh();else removeLinks();},350)}).observe(document.body,{subtree:true,childList:true});
setInterval(()=>refresh(),60000);refresh();
})();
