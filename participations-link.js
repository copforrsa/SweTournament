'use strict';
(()=>{
let uid='', groups=[], checkedAt=0, pending=false, generation=0;
function state(){try{return S}catch{return null}}
function removeLinks(){document.querySelectorAll('[data-swe-fund-link]').forEach(x=>x.remove());}
function draw(){
 const s=state();
 if(!s?.session?.user||s.publicMode||s.session.user.id!==uid){removeLinks();return;}
 const current=groups.find(g=>g.id===s.workspace?.id);
 const targets=[['view-home',current],['view-cooler',current],['view-permissions',current?.admin?current:null],['view-myplayer',current||groups[0]]];
 for(const [id,g] of targets){
   const el=document.getElementById(id);if(!el)continue;
   const old=el.querySelector('[data-swe-fund-link]');
   if(!g){old?.remove();continue;}
   if(old?.dataset.sweFundLink===g.id+':'+g.admin)continue;
   old?.remove();
   const card=document.createElement('div');card.className='card';card.dataset.sweFundLink=g.id+':'+g.admin;
   card.style.cssText='margin-top:14px;border:1px solid #cfe5db;border-radius:16px;padding:18px;background:var(--card,#fff)';
   const row=document.createElement('div');row.className='row';row.style.cssText='justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap';
   const copy=document.createElement('div');copy.style.cssText='min-width:0;flex:1';
   const heading=document.createElement('h2');heading.className='sectiontitle';heading.textContent='Caisse SWÉ · Participations & packs saison';heading.style.margin='0 0 6px';
   const desc=document.createElement('p');desc.className='muted';desc.style.margin='0';desc.textContent=g.admin?'Suivi privé des contributions, de la glacière, des soins et du lot de fin de saison. Gère aussi les habilitations.':'Enregistre les contributions volontaires, les packs et la répartition des fonds. Espace privé.';
   const a=document.createElement('a');a.href='./participations.html?workspace='+encodeURIComponent(g.id)+(id==='view-permissions'?'#delegates':'');a.textContent=id==='view-permissions'?'Gérer les droits caisse':'Ouvrir la caisse';a.style.cssText='display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:11px 18px;border-radius:11px;background:#075a42;color:#fff;text-decoration:none;font-weight:800;max-width:100%;text-align:center;box-sizing:border-box';
   copy.append(heading,desc);row.append(copy,a);card.append(row);
   if(id==='view-myplayer')el.append(card);else if(id==='view-home'&&el.querySelector('#hostWelcomeCard'))el.querySelector('#hostWelcomeCard').after(card);else el.prepend(card);
 }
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
