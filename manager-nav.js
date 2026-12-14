(()=>{
'use strict';
const by=id=>document.getElementById(id),root=document.documentElement;
const tab=v=>document.querySelector('.tabs .tab[data-view="'+v+'"]');
const nav=document.createElement('div');
nav.id='managerNav';
nav.innerHTML='<div class="mnTop"><strong>SWÉ <small>Gestionnaire</small></strong><div id="mnMain"></div><button id="mnAlerts" aria-label="Notifications">Notifications</button><button id="mnProfile" aria-expanded="false" aria-controls="mnAccount" aria-label="Profil"><span id="mnAvatar" aria-hidden="true"></span><span class="mnProfileText">Profil</span> ▾</button></div><div id="mnAccount" hidden></div><div id="mnSub"></div><div id="mnChoice" hidden></div>';
const main=by('main');
main.prepend(nav);
const labels={'simple-swe':'Créer un SWÉ',home:'Accueil',players:'Joueurs / Notes',ranking:'Classement',tournaments:'Tournois',league:'Ligue',teams:'Équipes',matches:'Matchs',cooler:'Glacière',permissions:'Autorisations',coorganizers:'Co-gestionnaires'};
const allowed=v=>{
 const el=tab(v);
 return el&&el.getAttribute('aria-disabled')!=='true'&&!el.classList.contains('swe-mobile-right-denied')&&!el.disabled&&!el.hidden&&!el.classList.contains('hidden')&&!el.classList.contains('disabled-tab')&&el.style.display!=='none'&&(!['permissions','coorganizers'].includes(v)||S.workspace.role==='admin');
};
function menu(open){
 by('mnAccount').hidden=!open;
 by('mnProfile').setAttribute('aria-expanded',String(open));
 root.classList.toggle('mnOpen',open);
}
function button(parent,label,click,selected=false){
 const el=document.createElement('button');el.type='button';el.textContent=label;el.onclick=click;
 if(selected)el.setAttribute('aria-current','page');
 parent.append(el);return el;
}
function go(v){
 menu(false);by('mnChoice').hidden=true;
 if(allowed(v))tab(v).click();
}
function competition(v,league){
 const candidates=S.tournaments.filter(t=>(t.format==='league')===league&&(v!=='matches'||t.status!=='finished'));
 if(candidates.some(t=>t.id===S.activeTour))return go(v);
 const area=by('mnChoice');area.hidden=false;area.replaceChildren();
 const label=document.createElement('b');
 label.textContent=candidates.length?(league?'Choisis un SWÉ de ligue':'Choisis un tournoi'):'Aucune compétition disponible pour cet onglet.';
 area.append(label);
 for(const t of candidates){
  button(area,[t.name,t.tournament_date].filter(Boolean).join(' · '),async()=>{
   if(!allowed(v)||area.inert)return;
   const previous=S.activeTour;
   area.inert=true;
   try{
    S.activeTour=t.id;
    await loadTournament();
    if(S.activeTour===t.id){renderAll();go(v)}
   }catch(e){if(S.activeTour===t.id)S.activeTour=previous;toast('Impossible de charger la compétition.')}
   finally{area.inert=false}
  });
 }
 button(area,'Fermer',()=>area.hidden=true);
}
let key='';
const disclosure=by('homeSettingsDisclosure'),stats=by('homeWorkspaceStats').closest('.card');
const summary=document.createElement('div');summary.id='mnSummary';
const placesMessage=document.createElement('section');placesMessage.id='mnPlacesMessage';placesMessage.hidden=true;
const banner=document.createElement('section');banner.id='mnPlacesHero';
banner.innerHTML='<small>SWÉ · MES LIEUX</small><h1>Tes terrains favoris</h1><p>Enregistre la position de tes terrains pour les retrouver dès la création de ton prochain SWÉ.</p>';
nav.after(banner,placesMessage);
let detailsKey='',placesMode=false,request=0;
function configureOptions(s){
 const admin=s.workspace.role==='admin';
 if(admin&&stats.parentNode!==disclosure){
  disclosure.querySelector('summary').textContent='Mon espace SWÉ & options';
  disclosure.querySelector('summary').after(summary,stats);
 }else if(!admin&&stats.parentNode===disclosure){
  disclosure.before(stats);summary.remove();
  disclosure.querySelector('summary').textContent='Mon abonnement et mes options';
 }
 const scope=s.session.user.id+':'+s.workspace.id+':'+s.workspace.role;
 if(detailsKey!==scope){detailsKey=scope;request++;summary.replaceChildren();if(admin&&disclosure.open)loadOptions()}
}
async function loadOptions(){
 if(!disclosure.open||S.workspace?.role!=='admin')return;
 const seq=++request,workspace=S.workspace.id;
 summary.textContent='Chargement des options…';
 try{
  const {data:d,error}=await sb.rpc('manager_options_v1',{p_workspace_id:workspace});
  if(seq!==request||workspace!==S.workspace?.id)return;
  if(error||!d)throw error;
  summary.replaceChildren();
  const metrics=[
   ['Mon abonnement',d.plan,d.special?'Accès spécial actif':d.trial?'Essai en cours':'Formule du groupe'],
   ['Co-gestionnaires en plus',String(d.paid),'Payés par le groupe · '+d.invitee+' payé(s) par les invités'],
   ['Glacière',S.workspaceFeatures.third_half_enabled?'Activée':'Désactivée','Option du groupe · réglable par SWÉ'],
   ['Mes lieux',d.places?'Accessible':'Verrouillé',d.places?'Lieux personnels géolocalisés':'Abonnement payant requis']
  ];
  for(const [title,value,info] of metrics){
   const tile=document.createElement('div');
   for(const [tag,text] of [['span',title],['strong',value],['small',info]]){
    const el=document.createElement(tag);el.textContent=text;tile.append(el);
   }
   summary.append(tile);
  }
 }catch(e){if(seq===request)summary.textContent='Options indisponibles. Ferme et rouvre ce volet pour réessayer.'}
}
disclosure.addEventListener('toggle',loadOptions);
function optionsPage(){
 go('home');if(disclosure.open)loadOptions();else disclosure.open=true;
 requestAnimationFrame(()=>disclosure.scrollIntoView({block:'start'}));
}
function syncPlaces(){
 const active=placesMode&&by('view-simple-swe')?.classList.contains('active')&&root.classList.contains('mnReady');
 root.classList.toggle('mnPlaces',!!active);
 const places=by('simplePlaces');
 placesMessage.hidden=!active||!!(places&&!places.hidden);
 if(active&&places&&!places.hidden)places.open=true;
}
function simplePage(places){
 menu(false);
 if(S.workspace.role!=='admin'||!allowed('simple-swe'))return;
 placesMode=places;key='';
 if(!by('view-simple-swe')?.classList.contains('active'))go('simple-swe');
 document.dispatchEvent(new Event('simple:request-places'));
 if(places)placesStatus();
 update();window.scrollTo(0,0);
}
function placesStatus(){
 const sel=by('swe4351Venue');
 if(sel?.dataset.failed){
  placesMessage.textContent='Impossible de charger tes lieux. ';
  button(placesMessage,'Réessayer',()=>simplePage(true));
 }else if(sel?.dataset.loaded&&by('simplePlaces')?.hidden){
  placesMessage.textContent='Mes lieux est réservé aux abonnements payants. Tu peux toujours choisir un complexe ou un lieu validé pour ton SWÉ.';
  button(placesMessage,'Voir mon abonnement',optionsPage);
 }else placesMessage.textContent='Chargement de tes lieux…';
 syncPlaces();
}
document.addEventListener('simple:places-ready',placesStatus);
document.addEventListener('simple:places-error',placesStatus);

function avatar(s){
 const host=by('mnAvatar'),p=s.playerDashboard?.profile,linked=s.players?.find(x=>x.id===s.myLinkedPlayerId);
 const sources=[by('adminPhotoPreview')?.dataset.src,s.onboardingStatus?.avatar_url,p?.avatar_url,linked?.avatar_url,s.session.user?.user_metadata?.avatar_url].filter(Boolean);
 const initial=(p?.nickname||linked?.name||s.onboardingStatus?.first_name||'Profil').trim().slice(0,1).toUpperCase();
 const id=JSON.stringify([s.session.user?.id,initial,...sources]);
 if(host.dataset.key===id)return;
 host.dataset.key=id;host.textContent=initial;
 if(!sources.length)return;
 const img=new Image();img.alt='';img.referrerPolicy='no-referrer';
 const choices=[...new Set(sources)];
 img.onerror=()=>{if(choices.length)img.src=choices.shift();else img.remove()};
 img.src=choices.shift();host.append(img);
}

function update(){
 const s=typeof S==='undefined'?null:S;
 const active=!!(s?.session&&s.spacesReady&&!s.publicMode&&!s.isSuperAdmin&&document.body.classList.contains('swe-management-space')&&['admin','coorganizer'].includes(s.workspace?.role)&&!main.classList.contains('hidden'));
 root.classList.toggle('mnReady',active);
 if(!active){placesMode=false;syncPlaces();key='';menu(false);if(s?.spacesReady||s?.publicMode||s?.isSuperAdmin)root.classList.remove('mnLoad');return}
 configureOptions(s);
 avatar(s);
 const wrapped=by('sweWrappedPreviewButton'),ranking=by('view-ranking');
 if(wrapped&&ranking&&!ranking.contains(wrapped))ranking.prepend(wrapped);
 const v=document.querySelector('.view.active')?.id.slice(5)||s.lastView;
 if(v!=='simple-swe')placesMode=false;
 syncPlaces();
 const league=s.tournaments?.find(t=>t.id===s.activeTour)?.format==='league';
 const section=['teams','matches'].includes(v)?(league?'league':'tournaments'):v==='ranking'?'players':v==='cooler'?'tournaments':v;
 const badge=id=>by(id)?.classList.contains('hidden')?'':by(id)?.textContent.trim()||'';
 const unread=badge('sweNotificationsUnreadBadge'),accepted=badge('coorgAcceptedBadge');
 const signature=JSON.stringify([s.workspace.id,s.workspace.role,v,placesMode,league,s.activeTour,unread,accepted,Object.keys(labels).filter(allowed),allowed('notifications'),by('newTournamentToggle')?.className]);
 if(key!==signature){
  key=signature;
  by('mnChoice').hidden=true;
  const photo=by('adminProfilePhoto');
  const top=by('mnMain'),sub=by('mnSub'),account=by('mnAccount');
  top.replaceChildren();sub.replaceChildren();account.replaceChildren();
  for(const name of ['home','tournaments','league','players']){
   const target=name==='players'&&!allowed(name)?'ranking':name;
   if(allowed(target))button(top,name==='players'?'Joueurs':labels[name],()=>go(target),name===section);
  }
  const options=section==='players'?['players','ranking']:section==='league'?['league','teams','matches','cooler']:section==='tournaments'?['tournaments','teams','matches','cooler']:[];
  for(const name of options)if(allowed(name))button(sub,labels[name],()=>['teams','matches'].includes(name)?competition(name,section==='league'):go(name),name===v);
  for(const name of ['coorganizers','permissions'])if(allowed(name))button(account,labels[name]+(name==='coorganizers'&&accepted?' · '+accepted:''),()=>go(name),name===v);
  if(s.workspace.role==='admin'){
   button(account,'Mon espace SWÉ & options',optionsPage);
   if(allowed('simple-swe')){
    button(top,'SWÉ',()=>simplePage(false),v==='simple-swe');
    if(v==='simple-swe'){
     button(sub,'Créer mon SWÉ',()=>simplePage(false),!placesMode);
     button(sub,'Mes lieux',()=>simplePage(true),placesMode);
    }
   }
  }
  by('mnAlerts').hidden=!allowed('notifications');
  if(photo){if(s.workspace.role!=='admin')photo.hidden=true;account.append(photo);}
  for(const m of s.memberships||[]){
   if(m.workspace_id!==s.workspace.id&&['admin','coorganizer'].includes(m.role))
    button(account,m.workspaces?.name||'Changer de groupe',()=>window.SWE_SPACES.selectGroup(m.workspace_id));
  }
  button(account,'Déconnexion',()=>{menu(false);by('logout')?.click()});
  const alerts=by('mnAlerts');
  alerts.textContent='Notifications';
  alerts.setAttribute('aria-label',unread?'Notifications · '+unread:'Notifications');
  if(unread){const count=document.createElement('span');count.textContent=unread;alerts.append(count)}
 }
 root.classList.remove('mnLoad');
}
by('mnProfile').onclick=()=>menu(by('mnAccount').hidden);
by('mnAlerts').onclick=()=>go('notifications');
document.addEventListener('keydown',e=>{if(e.key==='Escape'){menu(false);by('mnChoice').hidden=true}});
document.addEventListener('click',e=>{if(!e.target.closest('#managerNav,#main>header,#sweSpaceBar'))menu(false)});
const cooler=by('view-cooler');
if(cooler)new MutationObserver(()=>{
 const select=by('sweCoolerTour4278');
 if(!select||select.dataset.formatted)return;
 select.dataset.formatted='1';
 for(const option of select.options)option.textContent=option.textContent.replace(/(\d{4})-(\d{2})-(\d{2})/,'$3/$2/$1');
 const title=select.parentElement.querySelector('h2');
 if(title)title.textContent='Ma glacière';
}).observe(cooler,{childList:true,subtree:true});
const watch=new MutationObserver(update);
if(by('adminPhotoPreview'))watch.observe(by('adminPhotoPreview'),{attributes:true,attributeFilter:['data-src'],childList:true});
document.addEventListener('swe:player-profile-updated',update);
if(by('view-home'))watch.observe(by('view-home'),{childList:true});
for(const el of [document.body,main,...document.querySelectorAll('.view,.tabs .tab,#newTournamentToggle')])watch.observe(el,{attributes:true,attributeFilter:['class','style','disabled']});
if(document.querySelector('nav.tabs'))watch.observe(document.querySelector('nav.tabs'),{childList:true});
for(const id of ['sweNotificationsUnreadBadge','coorgAcceptedBadge'])if(by(id))watch.observe(by(id),{childList:true,subtree:true,attributes:true,characterData:true});
for(const type of ['swe:page-view','swe:rendered','DOMContentLoaded'])document.addEventListener(type,update);
document.addEventListener('change',e=>{if(['matchCompetitionSelect','teamCompetitionSelect'].includes(e.target.id))queueMicrotask(update)});
update();
})();
