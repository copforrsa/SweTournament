(()=>{
'use strict';
const by=id=>document.getElementById(id),home=by('view-home'),box=document.createElement('section');
box.id='swOverview';box.hidden=true;
box.innerHTML='<div class="ovHead"><label for="ovPick">Suivi du SWÉ</label><select id="ovPick"></select><button id="ovRefresh" type="button">Actualiser</button></div><div id="ovStatus" role="status"></div><div id="ovData"></div><section id="ovDetail" hidden tabindex="-1"></section>';
by('homeNextTournamentCard').after(box);
const paths={
 users:'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M1 21v-2a7 6 0 0 1 14 0v2M15 4a4 4 0 0 1 0 7M17 14q6 0 6 7',
 card:'M2 5h20v14H2zM2 10h20M6 15h3M12 15h1',
 cup:'M6 3h12v5a6 7 0 0 1-12 0zM6 5H2q0 7 6 7M18 5h4q0 7-6 7M12 15v6M7 21h10',
 pitch:'M1 4h22v16H1zM12 4v16M1 9h4v6H1M23 9h-4v6h4M12 9a3 3 0 1 0 .01 0',
 clip:'M8 5H4v17h16V5h-4M8 3h8v4H8zM8 13l3 3 5-6',
 ball:'M12 2a10 10 0 1 0 .01 0M12 7l5 4-2 5H9l-2-5zM12 7V2M7 11 2 9M17 11l5-2M9 16l-3 4M15 16l3 4',
 ice:'M3 9h18v12H3zM2 6h20v3H2zM8 6V3h8v3M10 12h4'
};
const pick=by('ovPick'),data=by('ovData'),detail=by('ovDetail'),status=by('ovStatus');
let scope='',selected='',lastActive='',sequence=0,stamp=0,loading=false,signature='';
function node(tag,text,cls){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
function control(label,icon,click,value){
 const b=node('button');b.type='button';
 if(icon)b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[icon]+'"/></svg>';
 const span=node('span');if(value!=null)span.append(node('b',value));span.append(node('span',label));b.append(span);b.onclick=click;return b;
}
function close(){detail.hidden=true;detail.replaceChildren()}
function open(title){
 close();detail.hidden=false;detail.append(control('Fermer',null,close),node('h3',title));detail.focus({preventScroll:true});detail.scrollIntoView({block:'nearest'});
}
function list(title,lines){
 open(title);for(const l of lines)detail.append(node('p',l));if(!lines.length)detail.append(node('p','Aucun élément pour ce SWÉ.'));
}
function visible(){return typeof S!=='undefined'&&S.session&&S.workspace?.role==='admin'&&S.workspaceFeatures.tournaments_enabled&&home.classList.contains('active')&&document.documentElement.classList.contains('mnReady')}
async function navigate(t,v){
 if(!visible())return;
 const target=document.querySelector('.tabs [data-view="'+v+'"]');
 if(!target||target.disabled||target.style.display==='none'||target.classList.contains('hidden'))return toast('Rubrique indisponible pour ce groupe.');
 if(v==='cooler'){
  if(!t.third_half_active)return toast('La glacière est désactivée pour ce SWÉ.');
  const root=by('view-cooler');
  const select=()=>{
   const sel=by('sweCoolerTour4278');
   if(!sel||root.dataset.setupWorkspace!==S.workspace.id||![...sel.options].some(o=>o.value===t.id))return false;
   sel.value=t.id;sel.dispatchEvent(new Event('change'));return true;
  };
  target.click();
  if(!select()){
   const obs=new MutationObserver(()=>{if(!root.classList.contains('active')||select())obs.disconnect()});
   obs.observe(root,{childList:true});setTimeout(()=>obs.disconnect(),10000);
  }
  return;
 }
 const previous=S.activeTour;
 try{
  if(previous!==t.id||v==='tournaments'){box.inert=true;S.activeTour=t.id;await loadTournament();if(S.activeTour!==t.id||!visible())return;renderAll()}
  target.click();
 }catch(e){if(S.activeTour===t.id)S.activeTour=previous;toast('Chargement impossible. Actualise le SWÉ.')}
 finally{box.inert=false}
}
function draw(t,d){
 const players=d.players,online=players.filter(p=>p.payment_preference==='online'),onsite=players.filter(p=>p.payment_preference!=='online'),guests=players.filter(p=>p.missing);
 const metrics=node('div',null,'ovMetrics'),tasks=node('div',null,'ovTasks'),links=node('div',null,'ovLinks');
 const enroll=()=>{list('Inscrits · '+t.name,players.map(p=>p.name+(p.substitute?' · Remplaçant':'')));if(t.status!=='finished')detail.append(control('Gérer les inscriptions',null,()=>{window.__sweOpenRegistrationLists??=new Set();window.__sweOpenRegistrationLists.add(t.id);navigate(t,'tournaments')}))};
 const pay=()=>{open('Paiements · '+t.name);const host=node('div');detail.append(host);window.sweMountTournamentPaymentReview(host,t,true)};
 const teams=()=>navigate(t,'teams'),matches=()=>navigate(t,'matches');
 metrics.append(control('Inscrits','users',enroll,players.length+' / '+(d.capacity??'—')),control('En ligne · payés','card',pay,online.filter(p=>p.paid).length+' / '+online.length),control('Sur place · payés','card',pay,onsite.filter(p=>p.paid).length+' / '+onsite.length),control('Équipes','cup',teams,d.teams),control('Terrains','pitch',()=>list('Terrains · '+t.name,d.pitches),d.pitches.length));
 tasks.append(node('h3','À traiter'));
 const requests=()=>{
  const item=[...document.querySelectorAll('#sweOrganizerRequests .swe-organizer-request')].find(x=>x.dataset.overviewTour===t.id);
  if(item){close();item.scrollIntoView({block:'center'});item.tabIndex=-1;item.focus({preventScroll:true})}
  else if(d.requests){
   list('Demandes d’inscription',['Actualisation des demandes du groupe…']);
   const obs=new MutationObserver(()=>{
    if(!visible()||pick.value!==t.id||detail.hidden){obs.disconnect();return}
    const row=[...document.querySelectorAll('#sweOrganizerRequests .swe-organizer-request')].find(x=>x.dataset.overviewTour===t.id);
    if(row){obs.disconnect();close();row.scrollIntoView({block:'center'})}
   });
   obs.observe(by('homeActionCenter'),{childList:true,subtree:true});
   const pending=detail.lastChild;
   setTimeout(()=>{obs.disconnect();if(pending.isConnected)pending.textContent='Demandes indisponibles. Actualise le suivi.'},8000);
   document.dispatchEvent(new Event('swe:requests-refresh'));
  }
  else list('Demandes d’inscription',[]);
 };
 for(const [count,label,action] of [[online.filter(p=>!p.paid).length,'En ligne · à vérifier',pay],[onsite.filter(p=>!p.paid).length,'Sur place · à encaisser',pay],[d.extras,'Glacière seule · à vérifier',pay],[d.requests,'Demandes d’inscription',requests],[guests.length,'Invités à évaluer',()=>list('Évaluations attendues',guests.map(p=>p.name+' · Hôte chargé de la note : '+p.sponsor))]]){
  const b=control(label,null,action);b.prepend(node('strong',count));b.append(node('i','›'));tasks.append(b);
 }
 const quick=node('div',null,'ovQuick');quick.append(node('h3','Accès rapides'),links);
 links.append(control('Inscriptions','clip',enroll),control('Paiements','card',pay),control('Équipes','users',teams),control('Matchs','ball',matches));
 const cooler=control('Glacière','ice',()=>navigate(t,'cooler'));cooler.disabled=!t.third_half_active||!S.workspaceFeatures.third_half_enabled;if(cooler.disabled)cooler.title='Glacière non activée';links.append(cooler);
 data.replaceChildren(metrics,tasks,quick);
}
async function refresh(force=false){
 if(!visible()){box.hidden=true;home.classList.remove('hasOverview');sequence++;loading=false;stamp=0;close();return}
 const tours=S.tournaments.filter(t=>t.format!=='league'&&t.workspace_id===S.workspace.id);
 const id=S.session.user.id+':'+S.workspace.id;
 if(scope!==id||lastActive!==S.activeTour){scope=id;lastActive=S.activeTour;selected=lastActive}
 const t=tours.find(x=>x.id===selected)||tours.find(x=>x.status!=='finished')||tours[0];
 box.hidden=!t;home.classList.toggle('hasOverview',!!t);
 if(!t){sequence++;data.replaceChildren();close();signature='';loading=false;return}
 selected=t.id;
 const sig=JSON.stringify([scope,selected,tours.map(x=>[x.id,x.name,x.tournament_date,x.status,x.third_half_active])]);
 if(signature!==sig){
  signature=sig;data.replaceChildren();close();force=true;
  pick.replaceChildren(...tours.map(x=>new Option((x.name||'Tournoi')+' · '+String(x.tournament_date||'').split('-').reverse().join('/')+(x.status==='finished'?' · Terminé':''),x.id)));
  pick.value=selected;
 }
 if(!force&&(loading||Date.now()-stamp<15000))return;
 const seq=++sequence;loading=true;by('ovRefresh').disabled=true;
 if(!data.childElementCount)status.textContent='Chargement du suivi…';
 try{
  const result=await sb.rpc('swe_manager_overview',{p_id:t.id});
  if(seq!==sequence||!visible())return;
  if(result.error||!result.data)throw Error();
  draw(t,result.data);status.textContent='';stamp=Date.now();
 }catch(e){if(seq===sequence)status.textContent='Suivi indisponible. Réessaie avec Actualiser.'}
 finally{if(seq===sequence){loading=false;by('ovRefresh').disabled=false}}
}
pick.onchange=()=>{selected=pick.value;refresh(true)};
by('ovRefresh').onclick=()=>refresh(true);
let timer;
function schedule(){clearTimeout(timer);timer=setTimeout(()=>refresh(),60)}
for(const event of ['swe:page-view','swe:rendered','DOMContentLoaded','visibilitychange'])document.addEventListener(event,schedule);
document.addEventListener('swe:overview-update',()=>{stamp=0;schedule()});
new MutationObserver(schedule).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
setInterval(()=>{if(!document.hidden&&visible())refresh()},60000);
schedule();
})();
