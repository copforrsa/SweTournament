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
function competition(v,league,force=false){
 const candidates=S.tournaments.filter(t=>(t.format==='league')===league&&(v!=='matches'||t.status!=='finished'))
  .sort((a,b)=>String(b.tournament_date||'').localeCompare(String(a.tournament_date||'')));
 if(!force&&candidates.some(t=>t.id===S.activeTour))return go(v);
 const area=by('mnChoice');if(area.inert)return;
 area.hidden=false;
 area.innerHTML='<header><b></b><button type="button">Fermer ×</button></header><input type="search" aria-label="Rechercher un SWÉ" placeholder="Nom, mois ou date du SWÉ…"><div role="status"></div><section></section>';
 area.querySelector('b').textContent=league?'Choisir une ligue':'Choisir un tournoi';
 area.querySelector('button').onclick=()=>{area.hidden=true;by('mnSwitch')?.focus()};
 const search=area.querySelector('input'),list=area.querySelector('section'),status=area.querySelector('[role=status]');
 const fold=x=>x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const workspace=S.workspace.id;
 function draw(){
  list.replaceChildren();let month='',count=0;
  for(const t of candidates){
   const iso=String(t.tournament_date||'').slice(0,10),d=new Date(iso+'T12:00:00Z');
   const group=isNaN(d)?'Date à préciser':d.toLocaleDateString('fr-FR',{month:'long',year:'numeric',timeZone:'UTC'});
   const date=isNaN(d)?'—':iso.split('-').reverse().join('/');
   const name=t.name||'SWÉ sans titre',active=t.id===S.activeTour;
   const text=fold([name,group,date,iso].join(' '));
   if(!fold(search.value.trim()).split(/\s+/).every(word=>text.includes(word)))continue;
   if(group!==month){month=group;const h=document.createElement('h3');h.textContent=month;list.append(h)}
   count++;
   const row=button(list,'',async()=>{
    if(!allowed(v)||area.inert||S.workspace.id!==workspace)return;
    const previous=S.activeTour;
    area.inert=true;status.textContent='Ouverture du SWÉ…';
    try{
     S.activeTour=t.id;
     await loadTournament();
     if(S.activeTour===t.id&&S.workspace.id===workspace){
      S.teamCompetitionId=t.id;renderAll();go(v);update();
     }
    }catch(e){
     if(S.activeTour===t.id)S.activeTour=previous;
     status.textContent='Impossible de charger ce SWÉ. Réessaie.';
    }finally{area.inert=false}
   },active);
   for(const value of [date,name,active?'✓ Sélectionné':t.status==='finished'?'Terminé  ›':'Ouvrir  ›']){
    const span=document.createElement('span');span.textContent=value;row.append(span);
   }
  }
  status.textContent=count?count+' SWÉ'+(count>1?' disponibles':' disponible'):'Aucun SWÉ trouvé.';
 }
 search.oninput=draw;draw();search.focus({preventScroll:true});area.scrollIntoView({block:'nearest'});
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
  placesMessage.textContent='Abonne-toi pour enregistrer tes terrains avec leur localisation et jusqu’à 5 photos. Les complexes et les lieux validés restent accessibles gratuitement.';
  button(placesMessage,'Découvrir les abonnements →',optionsPage);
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
 if(!active){by('mnChoice').hidden=true;placesMode=false;syncPlaces();key='';menu(false);
  // The legacy shell stays hidden until the actual player layout has been mounted.
  if(s?.session&&s.spacesReady&&document.body.classList.contains('swe-player-space')&&root.classList.contains('swe-player-home-active')&&by('view-myplayer')?.classList.contains('active')&&by('swePlayerHeader'))window.SWEBoot?.finish();
  return
 }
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
  if(['tournaments','league','teams','matches'].includes(v)&&allowed(v)){
   const current=s.tournaments.find(t=>t.id===s.activeTour&&(t.format==='league')===(section==='league'));
   const change=button(sub,section==='league'?(current?'Changer de ligue ▾':'Choisir une ligue ▾'):(current?'Changer de tournoi ▾':'Choisir un tournoi ▾'),()=>{
    if(!by('mnChoice').hidden){by('mnChoice').hidden=true;return}
    competition(v,section==='league',true);
   });
   change.id='mnSwitch';change.setAttribute('aria-controls','mnChoice');
  }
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
  if(['tournaments','league','simple-swe'].includes(section)){
   const inbox=button(sub,'Les invitations',()=>menu(false));
   inbox.dataset.inbox38=section==='simple-swe'?'simple':section;
   inbox.setAttribute('aria-haspopup','dialog');
   if(by('mnSwitch'))sub.append(by('mnSwitch'));
  }
  sub.style.setProperty('--sub-count',Math.max(1,sub.children.length-(by('mnSwitch')?2:0)));
  by('mnAlerts').hidden=!allowed('notifications');
  if(photo){if(s.workspace.role!=='admin')photo.hidden=true;account.append(photo);}
  for(const m of s.memberships||[]){
   if(m.workspace_id!==s.workspace.id&&['admin','coorganizer'].includes(m.role))
    button(account,m.workspaces?.name||'Changer de groupe',()=>window.SWE_SPACES.selectGroup(m.workspace_id));
  }
  const themeTitle=()=>root.dataset.sweTheme==='dark'?'Passer au mode clair':'Passer au mode sombre';
  const theme=button(account,themeTitle(),()=>{
   by('sweThemeToggle')?.click();theme.textContent=themeTitle();
  });
  theme.id='mnTheme';
  button(account,'Déconnexion',()=>{menu(false);by('logout')?.click()});
  const alerts=by('mnAlerts');
  alerts.textContent='Notifications';
  alerts.setAttribute('aria-label',unread?'Notifications · '+unread:'Notifications');
  if(unread){const count=document.createElement('span');count.textContent=unread;alerts.append(count)}
 }
 // Navigation and its modern styling are ready in the same rendering turn.
 window.SWEBoot?.finish();
}
by('mnProfile').onclick=()=>menu(by('mnAccount').hidden);
by('mnAlerts').onclick=()=>go('notifications');
document.addEventListener('keydown',e=>{if(e.key==='Escape'){menu(false);by('mnChoice').hidden=true}});
document.addEventListener('click',e=>{if(!e.target.closest('#mnAccount,#mnProfile,#sweThemeToggle'))menu(false)});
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
if(by('view-myplayer'))watch.observe(by('view-myplayer'),{childList:true,attributes:true,attributeFilter:['class','style','disabled']});
if(document.querySelector('nav.tabs'))watch.observe(document.querySelector('nav.tabs'),{childList:true});
for(const id of ['sweNotificationsUnreadBadge','coorgAcceptedBadge'])if(by(id))watch.observe(by(id),{childList:true,subtree:true,attributes:true,characterData:true});
for(const type of ['swe:page-view','swe:rendered','DOMContentLoaded'])document.addEventListener(type,update);
document.addEventListener('change',e=>{if(['matchCompetitionSelect','teamCompetitionSelect'].includes(e.target.id))queueMicrotask(update)});
update();
})();
