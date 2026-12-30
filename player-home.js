/* Player presentation only. Native .tab/.view routing and action handlers stay authoritative. */
(()=>{
'use strict';
if(window.SWEPlayerHome)return;
if(window.__SWE_PLAYER_HOME_R2)return;
window.__SWE_PLAYER_HOME_R2=true;
const E=id=>document.getElementById(id);
const state=()=>{try{return S}catch(_){return null}};
const api=()=>{try{return sb}catch(_){return null}};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const panels=['home','mine','stats','distinctions','season','group','profile','preferences','organizer','discover'];
// One visible menu, with the group reachable directly and preferences under the account menu.
const navPanels=['home','mine','discover','stats','group','profile','organizer'];
const navLabels=['Accueil','Mes SWÉ','Explorer','Stats','Groupe','Profil','Organiser'];
let selected='home',timer,userId='',generation=0,loadedAt=0,busy=false,community=null,loadError=false,inviteAnchor;
function node(tag,id,html){const n=document.createElement(tag);n.id=id;if(html)n.innerHTML=html;return n}
function group(n,sections,order,half=false){
 if(!n)return;
 n.dataset.playerSections=sections;n.style.setProperty('--player-order',order);
 n.classList.toggle('swe-player-half',half);
}
function shell(n){return n?.closest('.swe-profile-fold')||n}
function card(id){return shell(E(id)?.closest('.card'))}
window.sweVenueOffer=function(host){
 host.innerHTML='<div class="venueOffer35"><small>MES LIEUX · ABONNEMENT</small><h2>Retrouve tes terrains favoris</h2><p>Abonne-toi pour enregistrer tes terrains, préciser leur emplacement et ajouter jusqu’à 5 photos par lieu.</p><button type="button">Découvrir les abonnements →</button><p>Tu peux déjà jouer dans les complexes et sur les terrains validés.</p></div>';
 host.querySelector('button').onclick=()=>{
  if(!E('view-myplayer')?.classList.contains('active'))nativeView('myplayer');
  choose('organizer',true);window.scrollTo(0,0);
 };
};
async function myPortrait58(){
 const card=E('playerPortrait58'),uid=state()?.session?.user?.id;
 if(!card)return;
 card.hidden=true;card.replaceChildren();
 if(!uid)return;
 try{
 const {data}=await api().rpc('my_portraits58');
 if(!data?.length||state()?.session?.user?.id!==uid)return;
 const title=document.createElement('h2');title.textContent='Mon portrait SWÉ';card.append(title);
 for(const x of data){
 const name=document.createElement('strong'),text=document.createElement('p');
 name.textContent=x.player_name+' · '+x.group_name;text.textContent=x.portrait;card.append(name,text);
 }
 card.hidden=false;
 }catch{}
}
async function profilePlaces(){
 myPortrait58();
 const card=E('personalPlaces'),client=api();
 if(!card||!client)return;
 card.hidden=true;
 try{
  const {data,error}=await client.rpc('get_community_swe_venues');
  if(error||!data)return;
  if(!data.can_create){window.sweVenueOffer(card);card.hidden=false;return}
  card.innerHTML='<h2>Mes lieux</h2>';
  for(const x of data.venues.filter(x=>x.mine)){
   const row=document.createElement('p'),link=document.createElement('a');
   link.href='https://www.google.com/maps/search/?api=1&query='+Number(x.latitude)+','+Number(x.longitude);
   link.target='_blank';link.rel='noopener noreferrer';link.textContent=x.name+' · '+x.address+' ↗';
   row.append(link,' · '+(!x.shared?'Privé':x.status==='active'?'Publié':'En attente'));card.append(row);if(window.VenueSheet)card.append(window.VenueSheet.card(x,client));
  }
  const add=document.createElement('button');add.className='btn';add.textContent='＋ Ajouter un lieu';
  add.onclick=()=>{const show=()=>{const places=E('simplePlaces');if(!places||places.hidden)return;places.open=true;places.scrollIntoView({block:'start'});E('placeName')?.focus({preventScroll:true})};document.addEventListener('simple:places-ready',show,{once:true});creator();show()};
  card.append(add);card.hidden=false;
 }catch(_){card.hidden=true}
}
let replaying=false;
function recordPanel(panel,initial=false){
 if(replaying||!userId||userId!==state()?.session?.user?.id||state()?.publicMode)return;
 const previous=history.state?.swePlayer;
 const format=panel==='discover'?filter:'all';
 if(previous?.user===userId&&previous.panel===panel&&previous.format===format)return;
 const entry={...history.state,swePlayer:{user:userId,panel,format}};
 if(initial)history.replaceState(entry,'');
 else history.pushState(entry,'');
}
window.addEventListener('popstate',event=>{
 const route=event.state?.swePlayer;
 if(!route||route.user!==state()?.session?.user?.id||state()?.publicMode)return;
 const creating=E('view-simple-swe')?.classList.contains('active');
 if(!creating&&!E('view-myplayer')?.classList.contains('active'))return;
 replaying=true;
 try{
  if(document.documentElement.classList.contains('swe-organizer-setup-active')){
   E('workspaceSetup')?.classList.add('hidden');
   E('workspaceSetup')?.style.removeProperty('display');offerMode(false);
  }
  if(route.panel==='creator'){creator();return}
  if(creating)nativeView('myplayer');
  if(route.panel==='setup'){openOffers();return}
  if(route.panel==='discover')filter=route.format;
  choose(route.panel);closeAccount();
 }finally{replaying=false}
});
function choose(panel,focus=false){
 // Ancient links to Mes inscriptions now lead to the unified Mes SWÉ view.
 if(panel==='registrations')panel='mine';
 if(!panels.includes(panel))return;selected=panel;recordPanel(panel);if(panel==='profile'&&E('playerPortrait58'))E('playerPortrait58').dataset.uid='';paint();if(panel==='organizer'){if(window.SWEOrganizerOffers52?.mount)window.SWEOrganizerOffers52.mount();else openOffers();}
 if(focus){const target=E('view-myplayer').querySelector('[data-player-sections]:not(.swe-player-filtered) h2');if(target){target.tabIndex=-1;target.focus({preventScroll:true})}}
}
function nativeView(view){
 const b=document.querySelector('.tabs .tab[data-view="'+view+'"]');
 if(b&&!b.disabled&&!b.classList.contains('disabled-tab'))b.click();
}
function creator(){if(typeof window.openSimpleSweCreator==='function')window.openSimpleSweCreator('public');else E('simpleSweTab')?.click();if(E('view-simple-swe')?.classList.contains('active'))recordPanel('creator');syncMode()}
function openPlayerCard(){if(typeof window.SWEPlayerCard?.open==='function'){window.SWEPlayerCard.open();return}const native=E('swe4338CardBtn');if(native){native.click();return}if(typeof toast==='function')toast('Ta carte de joueur est encore en cours de chargement.')}
const formats=[['all','Tous'],['5','5V5'],['11','11V11'],['custom','Personnalisé']];
let filter='all',sizes=new Map(),discoveryError=false;
const category=n=>[5,11].includes(Number(n))?String(n):'custom';
let replying61=false,feedback61='';
function games61(){
 const own=new Set((community?.created||[]).map(x=>x.id));
 return (community?.participations||[]).filter(x=>!own.has(x.id)&&Date.parse(x.start_at)>Date.now()&&!['finished','cancelled','canceled'].includes(x.match_status)&&['invited','confirmed','requested','waiting'].includes(x.status)).sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at));
}
function format63(x){
 const n=Number(x.max_players);
 return n===10?'5V5':n===22?'11V11':n?'Personnalisé · '+n+' joueurs':'SWÉ';
}
function sent63(x){
 const rows=x.invitees||[];
 if(!rows.length)return '';
 const labels={invited:'En attente',confirmed:'Acceptée',declined:'Refusée',withdrawn:'Désistement',cancelled:'Annulée',expired:'Expirée',waiting:'Liste d’attente',requested:'Demandée'};
 return '<div class="sent63"><b>Invitations envoyées · '+rows.length+'</b>'+rows.map(r=>'<div><span>'+esc(r.name)+'</span><small class="'+(r.status==='invited'?'pending':r.status==='confirmed'?'accepted':'other')+'">'+esc(labels[r.status]||'À vérifier')+'</small></div>').join('')+'</div>';
}
// Only the server identifies the viewer's own team; equal nicknames do not imply identity.
function simpleTeamLabel(teams){
 return ({a:'Équipe A',b:'Équipe B',substitutes:'Remplaçant'})[teams?.my_team]||'';
}
function simpleTeamDetails(x,scope){
 const teams=x.published_teams;
 if(!teams?.published_at||!Array.isArray(teams.a)||!Array.isArray(teams.b))return '';
 const own=simpleTeamLabel(teams);
 const groups=[['a','Équipe A',teams.a],['b','Équipe B',teams.b]];
 if(Array.isArray(teams.substitutes)&&teams.substitutes.length)groups.push(['substitutes','Remplaçants',teams.substitutes]);
 const badge=own?'<span class="simple-my-team" data-my-team="'+esc(teams.my_team)+'">⚽ '+(teams.my_team==='substitutes'?'Tu es remplaçant':'Ton équipe : '+esc(own))+'</span>':'<span class="simple-my-team neutral">✓ Équipes validées</span>';
 const lists=groups.map(([key,label,players])=>'<section class="simple-roster-col'+(key===teams.my_team?' is-mine':'')+'"><h4>'+esc(label)+' · '+players.length+(key===teams.my_team?' <span>Ton équipe</span>':'')+'</h4><ul>'+players.map(player=>'<li'+(player?.me===true?' class="simple-roster-me"':'')+'>'+esc(typeof player==='string'?player:player?.name||'Joueur SWÉ')+(player?.me===true?' <b>Toi</b>':'')+'</li>').join('')+'</ul></section>').join('');
 return '<div class="simple-roster-wrap">'+badge+'<details class="simple-rosters" data-simple-rosters="'+esc(scope+':'+x.id)+'"><summary>Voir les compositions</summary><div class="simple-roster-grid">'+lists+'</div></details></div>';
}
function simpleTeamMarkup(container,html){
 if(!container||container._simpleTeamMarkup===html)return;
 const open=new Set([...container.querySelectorAll('details[data-simple-rosters][open]')].map(n=>n.dataset.simpleRosters));
 container.innerHTML=html;container._simpleTeamMarkup=html;
 container.querySelectorAll('details[data-simple-rosters]').forEach(n=>{if(open.has(n.dataset.simpleRosters))n.open=true});
}

/* Tournament history: server-scoped identity, published rosters and official awards. */
let tournamentData=null,tournamentBusy=false,tournamentLoaded=0,tournamentError=false,tournamentTicket=0,seasonPick='',seasonMetric='mvp';
const tourneys=()=>tournamentData?.tournaments||[];
const tourDate=x=>x?.tournament_date?String(x.tournament_date).split('-').reverse().join('/'):'Date à préciser';
const tourNote=x=>Number(x).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2});
const ownIds=x=>new Set((x.my_player_ids||[]).map(String));
const personalRows=x=>(window.SWETournamentMVP?.matchRatings(x)||[]).filter(r=>ownIds(x).has(String(r.playerId)));
const official=x=>x.tournament.status==='finished'&&x.tournament.rotation_state?.completion_reason!=='interrupted_no_winner';
const keepers=x=>{
 if(!official(x)||!x.awards_enabled||Number(x.tournament.rating_version)!==2)return [];
 const rows=window.SWERatingV2?.keeperRows(x)||[];return rows.filter(r=>r.cleanSheets>0&&r.cleanSheets===rows[0].cleanSheets);
};
function ownTitles(x){
 if(!official(x)||!x.awards_enabled)return [];
 const ids=ownIds(x),top=x.top||[],titles=[];
 if(top[0]&&ids.has(String(top[0].player_id)))titles.push('🏆 MVP du tournoi');
 if(top.some(r=>ids.has(String(r.player_id))))titles.push('⭐ Équipe du tournoi');
 if(keepers(x).some(r=>ids.has(String(r.id))))titles.push('🧤 Meilleur gardien');
 return titles;
}
function tournamentRoster(x,scope){
 if(!x)return '';
 const t=x.tournament,ids=ownIds(x),teams=x.teams||[],roster=x.roster||[],people=new Map((x.players||[]).map(p=>[String(p.id),p.name]));
 if(!t.teams_published_at)return '<p class="swe-tourney-empty">Composition non publiée. Elle apparaîtra après validation.</p>';
 if(!teams.length)return '<p class="swe-tourney-empty">Aucune composition enregistrée.</p>';
 const mine=teams.filter(tm=>roster.some(r=>r.team_id===tm.id&&ids.has(String(r.player_id))));
 const own=mine.length?'<span class="simple-my-team">⚽ Ton équipe : '+esc(mine.map(tm=>tm.name).join(' / '))+'</span>':'<span class="simple-my-team neutral">Équipes validées · Pas d’affectation enregistrée</span>';
 return '<div class="simple-roster-wrap">'+own+'<details class="simple-rosters" data-simple-rosters="'+esc(scope+':'+t.id)+'"><summary>Voir les '+teams.length+' compositions</summary><div class="simple-roster-grid">'+teams.map(tm=>{
  const list=roster.filter(r=>r.team_id===tm.id),isMine=mine.includes(tm),color=/^#[0-9a-f]{6}$/i.test(tm.color||'')?tm.color:'#557466';
  return '<section class="simple-roster-col'+(isMine?' is-mine':'')+'"><h4><i class="swe-tourney-dot" style="--team-color:'+color+'"></i>'+esc(tm.name)+' · '+list.length+(isMine?' <span>Ton équipe</span>':'')+'</h4><ul>'+list.map(r=>'<li'+(ids.has(String(r.player_id))?' class="simple-roster-me"':'')+'>'+esc(people.get(String(r.player_id))||'Joueur SWÉ')+(ids.has(String(r.player_id))?' <b>Toi</b>':'')+'</li>').join('')+'</ul></section>';
 }).join('')+'</div></details></div>';
}
function tournamentNotes(x){
 if(!x.notes_enabled)return '<p class="swe-tourney-empty">Les notes de match ne sont pas activées pour ce groupe.</p>';
 const rows=personalRows(x),matches=new Map((x.matches||[]).map(m=>[m.id,m])),teams=new Map((x.teams||[]).map(t=>[t.id,t.name]));
 if(!rows.length)return '<p class="swe-tourney-empty">'+(x.tournament.status==='finished'?'Aucune note individuelle enregistrée pour ce tournoi.':'Tes notes apparaîtront à la validation de chaque match joué.')+'</p>';
 const average=rows.reduce((n,r)=>n+r.rating,0)/rows.length;
 const items=rows.slice().sort((a,b)=>Number(matches.get(a.matchId)?.match_order||0)-Number(matches.get(b.matchId)?.match_order||0)).map(r=>{
  const m=matches.get(r.matchId),home=r.teamId===m.home_team_id,own=home?m.home_score:m.away_score,opp=home?m.away_score:m.home_score;
  return '<div class="swe-tourney-match"><div><small>Match '+esc(m.match_order??'')+(m.pitch?' · '+esc(m.pitch):'')+'</small><strong>'+esc(teams.get(r.teamId)||'Ton équipe')+' <span class="swe-tourney-score">'+own+' – '+opp+'</span> '+esc(teams.get(home?m.away_team_id:m.home_team_id)||'Adversaire')+'</strong><small>'+r.g+' but'+(r.g===1?'':'s')+' · '+r.a+' passe'+(r.a===1?'':'s')+(r.goalkeeperBonus?' · 🧤 Goal de feu +0,75':'')+'</small></div><b class="swe-tourney-grade">'+tourNote(r.rating)+'<small>/10</small></b></div>';
 }).join('');
 return '<details class="swe-tourney-details" data-simple-rosters="notes:'+esc(x.tournament.id)+'"><summary>Mes notes · '+rows.length+' match'+(rows.length===1?'':'s')+' <b>'+tourNote(average)+'/10</b></summary>'+items+'</details>';
}
function tournamentAwards(x,scope){
 if(!official(x)||!x.awards_enabled)return x.tournament.status==='finished'&&x.tournament.rotation_state?.completion_reason==='interrupted_no_winner'?'<p class="swe-tourney-empty">Tournoi interrompu : bilan des matchs joués, sans distinction officielle.</p>':'';
 const top=x.top||[],goalies=keepers(x),ids=ownIds(x),titles=ownTitles(x);
 if(!top.length&&!goalies.length)return '<p class="swe-tourney-empty">Aucune distinction officielle enregistrée.</p>';
 return '<div class="swe-tourney-awards">'+(titles.length?'<div class="swe-tourney-badges">'+titles.map(t=>'<span>'+t+'</span>').join('')+'</div>':'')+'<details class="swe-tourney-details" data-simple-rosters="awards:'+esc(scope+':'+x.tournament.id)+'"><summary>Distinctions'+(top[0]?' · MVP : '+esc(top[0].name):'')+'</summary><div class="swe-tourney-award-list">'+(top.length?'<h4>⭐ Équipe du tournoi · Top '+top.length+'</h4>'+top.map((r,i)=>'<div class="swe-tourney-rank'+(ids.has(String(r.player_id))?' is-me':'')+'"><span>'+(i===0?'🏆':i+1)+'</span><strong>'+esc(r.name)+(ids.has(String(r.player_id))?' <small>Toi</small>':'')+'</strong><b>'+tourNote(r.avg_rating)+'/10</b></div>').join(''):'')+(goalies.length?'<h4>🧤 Meilleur gardien'+(goalies.length>1?' · Ex æquo':'')+'</h4>'+goalies.map(r=>'<div class="swe-tourney-rank'+(ids.has(String(r.id))?' is-me':'')+'"><span>🧤</span><strong>'+esc(r.name)+(ids.has(String(r.id))?' <small>Toi</small>':'')+'</strong><b>'+r.cleanSheets+' clean sheet'+(r.cleanSheets===1?'':'s')+'</b></div>').join(''):'')+'</div></details></div>';
}
function tournamentCard(x){
 const t=x.tournament,finished=t.status==='finished',status=t.expired81?'Expiré':finished?'Terminé':t.status==='live'?'En cours':t.teams_published_at?'Équipes validées':'À venir';
 return '<article class="swe-tourney-card"><header><div><h3>'+esc(t.name||'Tournoi SWÉ')+'</h3><small>'+esc(tourDate(t))+' · '+esc(t.workspace_name||'')+(t.venue?' · '+esc(t.venue):'')+'</small></div><span class="swe-player-pill">'+status+'</span></header>'+tournamentRoster(x,'tournament')+(t.teams_published_at?tournamentNotes(x)+tournamentAwards(x,'history'):'')+'</article>';
}
function tournamentSetup(view){
 const section=node('section','playerTournamentHistory','<div class="swe-tourney-heading"><h2>Mes tournois</h2><button type="button" id="playerTournamentRefresh">Actualiser</button></div><div id="playerTournamentRows" aria-live="polite"></div>');
 section.className='card swe-tourney-panel';view.append(section);group(section,'mine',22);
 E('playerTournamentRefresh').onclick=()=>loadTournamentData(true);
 const active=node('section','playerActiveTournaments','<div id="playerActiveTournamentRows"></div>');view.append(active);group(active,'home',2);
 const tabs=node('nav','playerStatsTabs','<button type="button" data-player-panel="stats">Mes stats</button><button type="button" data-player-panel="distinctions">Distinctions</button><button type="button" data-player-panel="season">Classement de la saison</button>');
 tabs.setAttribute('aria-label','Statistiques joueur');view.append(tabs);group(tabs,'stats distinctions season',6);
 const awards=node('section','playerDistinctions','<h2>Mes distinctions</h2><div id="playerDistinctionRows" aria-live="polite"></div>');awards.className='card swe-tourney-panel';view.append(awards);group(awards,'distinctions',10);
 const season=node('section','playerSeasonRankings','<h2>Classement de la saison</h2><div id="playerSeasonRows" aria-live="polite"></div>');season.className='card swe-tourney-panel';view.append(season);group(season,'season',10);
 season.addEventListener('change',e=>{if(e.target.id==='playerSeasonSelect'){seasonPick=e.target.value;renderTournamentData()}});
 season.addEventListener('click',e=>{const b=e.target.closest('[data-season-metric]');if(b){seasonMetric=b.dataset.seasonMetric;renderTournamentData()}});
}
function rankingsMarkup(){
 const seasons=tournamentData?.seasons||[];
 if(!seasons.length)return '<p class="muted">Aucun classement de saison disponible pour tes groupes liés.</p>';
 const season=seasons.find(s=>s.id===seasonPick)||seasons.find(s=>s.is_active)||seasons[0];seasonPick=season.id;
 const metrics=[...(season.mvp_enabled?[['mvp','MVP']]:[]),...(season.rankings_enabled?[['g','Buteurs'],['a','Passeurs']]:[])];
 if(!metrics.some(([k])=>k===seasonMetric))seasonMetric=metrics[0]?.[0]||'mvp';
 const ids=ownIds(season),key=seasonMetric==='mvp'?'mvp_count':seasonMetric;
 const rows=(seasonMetric==='mvp'?season.mvp?.players||[]:season.players||[]).filter(r=>Number(r[key])>0).slice().sort((a,b)=>Number(b[key])-Number(a[key])||(key==='mvp_count'?0:Number(b[key==='g'?'a':'g'])-Number(a[key==='g'?'a':'g']))||String(a.name).localeCompare(String(b.name),'fr')||String(a.id||a.player_id).localeCompare(String(b.id||b.player_id)));
 const rank=rows.findIndex(r=>ids.has(String(r.id||r.player_id)));
 return '<label class="swe-tourney-season-label">Groupe et saison<select id="playerSeasonSelect">'+seasons.map(s=>'<option value="'+esc(s.id)+'"'+(s.id===season.id?' selected':'')+'>'+esc(s.workspace_name+' · '+s.name)+(s.is_active?' (en cours)':'')+'</option>').join('')+'</select></label><div class="swe-tourney-metrics">'+metrics.map(([k,l])=>'<button type="button" data-season-metric="'+k+'" aria-pressed="'+(k===seasonMetric)+'">'+l+'</button>').join('')+'</div><p class="swe-tourney-position">'+(rank>=0?'Ta position : <b>'+(rank+1)+' / '+rows.length+'</b> · '+Number(rows[rank][key])+' '+(key==='mvp_count'?'MVP':key==='g'?'buts':'passes'):'Tu ne figures pas encore dans ce classement.')+'</p>'+(seasonMetric==='mvp'?'<p class="muted">'+(season.mvp?.rated_tournaments??0)+' tournoi(s) avec un MVP officiel.</p>':'')+(rows.length?'<div class="swe-tourney-ranking">'+rows.map((r,i)=>'<div class="swe-tourney-rank'+(ids.has(String(r.id||r.player_id))?' is-me':'')+'"><span>'+(i+1)+'</span><strong>'+esc(r.name)+(ids.has(String(r.id||r.player_id))?' <small>Toi</small>':'')+'</strong><b>'+Number(r[key])+'</b></div>').join('')+'</div>':'<p class="muted">Aucun résultat enregistré.</p>');
}
function renderTournamentData(){
 const out=E('playerTournamentRows');if(!out)return;
 const list=tourneys(),history=list.filter(x=>x.tournament.status==='finished'||x.tournament.expired81),active=list.filter(x=>!history.includes(x));
 const message=tournamentError?'<p class="muted">Impossible d’actualiser tes tournois. Réessaie avec Actualiser.</p>':'<p class="muted">Chargement de tes tournois…</p>';
 simpleTeamMarkup(out,!tournamentData?message:(active.length?'<h3 class="swe-tourney-subhead">À venir et en cours</h3>'+active.map(tournamentCard).join(''):'')+(history.length?'<h3 class="swe-tourney-subhead">Historique de mes tournois</h3>'+history.map(tournamentCard).join(''):'')+(!list.length?'<p class="muted">Aucun tournoi lié à ton compte SWÉ pour le moment.</p>':''));
 const ready=active.filter(x=>x.tournament.teams_published_at);
 simpleTeamMarkup(E('playerActiveTournamentRows'),ready.length?'<h2>Mes équipes de tournoi</h2>'+ready.map(x=>'<article class="swe-tourney-card"><header><h3>'+esc(x.tournament.name||'Tournoi SWÉ')+'</h3><small>'+esc(tourDate(x.tournament))+'</small></header>'+tournamentRoster(x,'home-tournament')+'<button type="button" data-player-panel="mine">Voir mes tournois →</button></article>').join(''):'');
 const won=history.filter(x=>ownTitles(x).length),awarded=history.filter(x=>!won.includes(x)&&official(x)&&x.awards_enabled&&((x.top||[]).length||keepers(x).length));
 const counts=[['🏆','MVP',won.filter(x=>ownTitles(x).includes('🏆 MVP du tournoi')).length],['⭐','Équipe du tournoi',won.filter(x=>ownTitles(x).includes('⭐ Équipe du tournoi')).length],['🧤','Meilleur gardien',won.filter(x=>ownTitles(x).includes('🧤 Meilleur gardien')).length]];
 simpleTeamMarkup(E('playerDistinctionRows'),!tournamentData?message:'<div class="swe-tourney-totals">'+counts.map(([icon,label,n])=>'<div><span>'+icon+' '+label+'</span><strong>'+n+'</strong></div>').join('')+'</div>'+(won.length?'<h3>Mes récompenses</h3>'+won.map(x=>'<article class="swe-tourney-card"><header><div><h3>'+esc(x.tournament.name||'Tournoi SWÉ')+'</h3><small>'+esc(tourDate(x.tournament))+' · '+esc(x.tournament.workspace_name)+'</small></div></header>'+tournamentAwards(x,'won')+'</article>').join(''):'<p class="muted">Pas encore de distinction personnelle enregistrée.</p>')+(awarded.length?'<h3>Autres palmarès de mes tournois</h3>'+awarded.map(x=>'<article class="swe-tourney-card"><header><div><h3>'+esc(x.tournament.name||'Tournoi SWÉ')+'</h3><small>'+esc(tourDate(x.tournament))+'</small></div></header>'+tournamentAwards(x,'palmares')+'</article>').join(''):''));
 simpleTeamMarkup(E('playerSeasonRows'),!tournamentData?message:rankingsMarkup());
}
async function loadTournamentData(force=false){
 const uid=state()?.session?.user?.id,c=api();if(!uid||!c||tournamentBusy||(!force&&Date.now()-tournamentLoaded<45000))return;
 tournamentBusy=true;tournamentError=false;const ticket=++tournamentTicket;let timer;
 try{
  const result=await Promise.race([c.rpc('get_my_tournament_history_v143'),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),15000)})]);
  if(ticket!==tournamentTicket||state()?.session?.user?.id!==uid)return;
  if(result.error)throw result.error;tournamentData=result.data||{tournaments:[],seasons:[]};
 }catch(_){if(ticket===tournamentTicket)tournamentError=true}
 finally{clearTimeout(timer);if(ticket===tournamentTicket&&state()?.session?.user?.id===uid){tournamentBusy=false;tournamentLoaded=Date.now();renderTournamentData();}}
}

function draw61(){
 const deck=E('personal61');if(!deck)return;
 const games=games61(),pending=games.filter(x=>x.status==='invited');
 const inbox=E('mineActions')?.querySelector('[data-inbox38]');
 if(inbox)inbox.textContent='Les invitations'+(pending.length?' · '+pending.length:'');
 const visible=selected==='home'?pending:games.filter(x=>selected!=='discover'||filter==='all'||category(x.max_players/2)===filter);
 const cardsFor=items=>items.map(x=>{
  const invited=x.status==='invited',date=new Date(x.start_at);
  const day=date.toLocaleDateString('fr-FR',{timeZone:'America/Martinique',day:'2-digit',month:'short'}).split(' ');
  const format=format63(x);
  return '<article><div class="date61"><b>'+esc(day[0])+'</b>'+esc(day[1])+'</div><div class="info61"><small>'+format+' · '+(invited?'Invitation à confirmer':x.status==='confirmed'?'Inscription confirmée':x.status==='waiting'?'Liste d’attente':'Demande en attente')+'</small><strong>'+esc(x.title||'Mon SWÉ')+'</strong><span>'+esc(formatDate(x.start_at))+' · '+esc([x.venue_name,x.terrain_label].filter(Boolean).join(' · ')||'Lieu à confirmer')+'</span></div><div class="actions61">'+(invited?'<button type="button" data-answer61="yes" data-id="'+esc(x.id)+'">Accepter</button><button type="button" data-answer61="no" data-id="'+esc(x.id)+'">Refuser</button>':'')+((x.visibility==='public'||['confirmed','invited','waiting','requested'].includes(x.status))?'<a href="/swe-public.html?swe='+encodeURIComponent(x.id)+'">'+(x.published_teams?'Voir les équipes →':'Voir le match →')+'</a>':'')+'</div>'+simpleTeamDetails(x,'active')+'</article>';
 }).join('');
 const cards=cardsFor(visible);
 const native=E('myPlayerInvites');
 if(native){
  let extra=E('simpleInvites63');
  if(!extra){extra=node('div','simpleInvites63','');native.before(extra);extra.onclick=respond61}
  const html=cardsFor(pending);
  if(extra._html!==html){extra.innerHTML=html;extra._html=html}
  extra.hidden=!pending.length;
  extra.querySelectorAll('button').forEach(b=>b.disabled=replying61);
 }
 const markup=cards+(feedback61?'<div role="status">'+esc(feedback61)+'</div>':'');
 simpleTeamMarkup(deck,markup);
 deck.hidden=!markup;
 deck.querySelectorAll('button').forEach(b=>b.disabled=replying61);
}
async function respond61(e){
 const b=e.target.closest('[data-answer61]');if(!b||replying61)return;
 const x=games61().find(x=>x.id===b.dataset.id&&x.status==='invited');if(!x)return;
 const yes=b.dataset.answer61==='yes',uid=state()?.session?.user?.id;
 if(!uid||(!yes&&!confirm('Refuser l’invitation à « '+x.title+' » ?')))return;
 replying61=true;feedback61='Enregistrement…';draw61();
 try{
  const {data,error}=await api().rpc('respond_community_swe_invite',{p_swe_id:x.id,p_accept:yes});
  if(state()?.session?.user?.id!==uid)return;
  if(error)throw error;
  if(!['confirmed','declined'].includes(data?.status))throw Error('Actualise tes invitations pour vérifier ta réponse.');
  x.status=data.status;
  feedback61=data.status==='waiting'?'Tu es sur la liste d’attente.':data.status==='confirmed'?'Inscription confirmée pour « '+x.title+' ».':'Invitation refusée.';
  loadedAt=0;discoveryLoadedAt=0;renderCommunity();filterDiscovery();loadCommunity(true);loadPublicDiscovery();
 }catch(err){if(uid===state()?.session?.user?.id)feedback61=err.message||'Réponse impossible. Réessaie.'}
 finally{replying61=false;draw61()}
}
function drawHome(){
 const d=state()?.playerDashboard||{},p=d.profile||{},st=d.stats||{};
 const name=p.nickname||p.first_name||p.display_name||'';
 E('simpleWelcome').textContent=name?'Bonjour, '+name:'Bienvenue sur SWÉ';
 E('simpleNick').textContent=name||'Mon profil';
 for(const id of ['simpleAvatar','swePlayerAvatar']){
  const a=E(id);a.textContent=(name||'S')[0].toUpperCase();
  if(p.avatar_url){const img=new Image();img.alt='';img.onerror=()=>img.remove();img.src=p.avatar_url;a.append(img)}
 }
 E('simpleMetrics').innerHTML=[['matches','Matchs'],['wins','Victoires'],['goals','Buts'],['assists','Passes']].map(([key,l])=>'<span><strong>'+esc(st[key]??0)+'</strong>'+l+'</span>').join('');
 const events=(d.my_swes||[]).filter(x=>!['cancelled','declined','late_withdrawal'].includes(x.registration_status)).map(x=>({
  date:x.tournament_date+'T'+(x.start_time||'23:59'),title:x.tournament_name,venue:x.venue,
  when:[x.tournament_date?.split('-').reverse().join('/'),x.start_time?.slice(0,5)].filter(Boolean).join(' · '),
  url:x.public_token&&x.tournament_id?'/?public='+encodeURIComponent(x.public_token)+'&view=tournament&tournament='+encodeURIComponent(x.tournament_id):''
 }));
 for(const x of [...(community?.created||[]),...(community?.participations||[]).filter(x=>x.status==='confirmed'&&!['cancelled','finished','canceled'].includes(x.match_status))]){
  if(['finished','cancelled'].includes(x.status))continue;
  events.push({date:x.start_at,title:x.title,format:format63(x),when:formatDate(x.start_at),venue:[x.venue_name,x.terrain_label].filter(Boolean).join(' · '),count:x.max_players&&x.confirmed!=null?Number(x.confirmed)+' / '+x.max_players+' joueurs':'',id:x.id,published_teams:x.published_teams,published:!!x.published_teams,url:'/swe-public.html?swe='+encodeURIComponent(x.id)});
 }
 const next=events.filter(x=>Date.parse(x.date)>Date.now()).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))[0];
 const hero=E('simpleNext');
 hero.toggleAttribute('data-idle61',!next);
 simpleTeamMarkup(hero,next?'<small>PROCHAIN SWÉ'+(next.format?' · '+esc(next.format):'')+'</small><h2>'+esc(next.title||'Mon match')+'</h2><p>'+esc(next.when)+'<br>'+esc(next.venue||'Lieu à confirmer')+'</p><b>'+esc(next.count||'')+'</b>'+simpleTeamDetails(next,'home')+(next.url?'<a href="'+esc(next.url)+'">'+(next.published?'Voir les équipes →':'Voir le match →')+'</a>':'<button data-player-panel="mine">Mes inscriptions →</button>'):'<small>SWÉ SIMPLE</small><h2>On joue quand ?</h2><p>Choisis ton format ou crée un match avec tes amis.</p><button type="button" data-player-panel="discover">Explorer les matchs →</button>');
}
function filterDiscovery(){
 const listing=E('sweIndependentDiscoveryRows');if(!listing)return;
 const ids=new Set(),dash=state()?.playerDashboard||{};
 const native=E('myPlayerOpportunities');
 let count=0;
 function show(row,id,kind,available){
  const visible=available&&!ids.has(id)&&(filter==='all'||filter===kind);
  row.classList.toggle('simpleExcluded',!visible);
  if(visible){ids.add(id);count++}
 }
 native?.querySelectorAll('.player-opportunity').forEach(row=>{
  const b=row.querySelector('[data-player-direct-join],[data-player-request-join]');
  const id=b?.dataset.playerDirectJoin||b?.dataset.playerRequestJoin;
  const x=(dash.upcoming_swes||[]).find(x=>String(x.tournament_id)===id);
  show(row,id,category(sizes.get(id)??x?.team_size),!!id&&x?.registration_open!==false&&Number(x?.remaining_places??1)>0);
 });
 for(const x of games61())if(filter==='all'||category(x.max_players/2)===filter){ids.add('simple-'+x.id);count++}
 for(const row of listing.children)show(row,row.dataset.game,row.dataset.kind,true);
 E('simpleEmpty').textContent=discoveryLoading?'Recherche des matchs…':discoveryError?'Certains matchs sont indisponibles. Actualise la liste.':count?'':'Aucun match disponible dans ce format pour le moment.';
 const prompt=E('explorePrompt');
 prompt.style.setProperty('--player-order',count?25:5);
 E('exploreLead').textContent=count?'Envie de jouer à un autre moment ?':'Et si tu lançais le prochain match ?';
 E('exploreCreate').textContent=filter==='5'?'＋ Créer un SWÉ 5V5':filter==='11'?'＋ Créer un SWÉ 11V11':'＋ Créer mon SWÉ';
 E('simpleFilters').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(filter===b.dataset.format)));
}

window.sweCallSlot=async(id,out)=>{
 try{const r=await api().rpc('swe_call_available_v1',{p_id:id});if(r.error)throw r.error;
 out.textContent=r.data? r.data+(r.data===1?' invitation envoyée':' invitations envoyées'):'Aucun nouveau joueur disponible.'}
 catch(e){out.textContent=e.message||'Envoi impossible. Réessaie dans Mes SWÉ.'}
};
function ensure(view){
 if(E('swePlayerHeader'))return;
 const header=node('header','swePlayerHeader','<a class="swe-player-brand" href="?start=player" aria-label="Accueil joueur SWÉ"><i>SWÉ</i> Simple</a><nav id="swePlayerNav" aria-label="Rubriques de mon espace joueur">'+navPanels.map((p,i)=>'<button type="button" data-player-panel="'+p+'">'+navLabels[i]+'</button>').join('')+'</nav><button id="swePlayerHomeAlerts" aria-label="Notifications"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 18h16l-2-4V9a6 6 0 0 0-12 0v5zM10 21q2 2 4 0"/></svg></button><div id="swePlayerAccount"><button type="button" id="swePlayerAccountToggle" aria-expanded="false" aria-controls="swePlayerAccountMenu"><span id="swePlayerAvatar" aria-hidden="true">●</span><span id="swePlayerName">Mon compte</span><span aria-hidden="true">⌄</span></button><div id="swePlayerAccountMenu" class="swe-player-account-menu hidden"><button type="button" data-player-panel="profile">Mon profil</button><button type="button" data-player-panel="preferences">Mes préférences</button><button type="button" id="swePlayerLogout">Se déconnecter</button></div></div>');
 view.prepend(header);tournamentSetup(view);
 const profileBanner=node('section','playerProfileBanner','<small>SWÉ SIMPLE</small><h2>Mon profil</h2><button type="button" data-player-panel="preferences">Mes préférences →</button>');
 group(profileBanner,'profile preferences',0);view.append(profileBanner);
 view.addEventListener('click',async e=>{
 const b=e.target.closest('[data-call-slot]');if(!b||b.disabled)return;
 b.disabled=true;await window.sweCallSlot(b.dataset.callSlot,b.nextElementSibling);b.disabled=false;
 });
 const places=node('section','personalPlaces','');places.hidden=true;places.className='card';view.append(places);group(places,'profile',25);
 const portrait=node('section','playerPortrait58','');portrait.hidden=true;portrait.className='card';view.append(portrait);group(portrait,'profile',2);
 header.querySelector('a').onclick=e=>{e.preventDefault();choose('home')};
 E('swePlayerLogout').onclick=()=>E('logout')?.click();
 E('swePlayerAccountToggle').onclick=e=>{e.stopPropagation();const open=!E('swePlayerAccountMenu').classList.contains('hidden');closeAccount();if(!open){E('swePlayerAccountMenu').classList.remove('hidden');e.currentTarget.setAttribute('aria-expanded','true')}};
 const hero=node('section','swePlayerQuick',`
 <div class="simpleTitle"><h1 id="simpleWelcome"></h1><button id="swePlayerCreateQuick">＋ Créer un SWÉ</button></div>
 <div class="simplePair"><article id="simpleNext"></article>
 <aside id="simpleProfile"><button data-player-panel="profile"><span id="simpleAvatar"></span><span><strong id="simpleNick"></strong>Mon profil</span></button>
 <button data-player-panel="stats" id="simpleMetrics"></button><button id="simpleCard">Ma carte de joueur →</button></aside></div>
 <div class="simpleTitle"><h2>SWÉ à rejoindre</h2><button data-player-panel="discover">Tout voir →</button></div>
 <div class="simpleFormats">${formats.slice(1).map(([k,l],i)=>'<button data-player-panel="discover" data-format="'+k+'" style="--photo:url(assets/simple/field-'+(i+1)+'.webp)"><span>'+l+'</span><b>Voir les matchs →</b></button>').join('')}</div>`);
 view.append(hero);E('swePlayerCreateQuick').onclick=creator;E('simpleCard').onclick=openPlayerCard;
 E('swePlayerHomeAlerts').onclick=()=>{
  const notifications=E('sweOrganizerNotificationsV54');
  if(notifications&&view.contains(notifications)){choose('mine');notifications.scrollIntoView({behavior:'smooth',block:'center'})}
  else if(E('view-notifications')&&['admin','coorganizer'].includes(state()?.workspace?.role))nativeView('notifications');
  else choose('mine',true);
 };
 const deck=node('section','personal61','');deck.setAttribute('aria-label','Mes invitations et matchs');deck.onclick=respond61;view.append(deck);group(deck,'home discover mine',4);
 const filters=node('section','simpleFilters','<h2>SWÉ à rejoindre</h2>'+formats.map(([k,l])=>'<button data-format="'+k+'" data-player-panel="discover">'+l+'</button>').join('')+'<p id="simpleEmpty" role="status"></p>');
 view.append(filters);group(filters,'discover',3);
 const prompt=node('section','explorePrompt','<strong>SWÉ SIMPLE</strong><h2 id="exploreLead"></h2><p>Choisis ton terrain, fixe l’heure et invite tes amis.</p><button type="button" id="exploreCreate"></button>');
 view.append(prompt);group(prompt,'discover',5);
 E('exploreCreate').onclick=()=>{
  const cap=({5:'10',11:'22',custom:'custom'})[filter];
  creator();
  if(cap)document.querySelector('#view-simple-swe [data-simple-cap="'+cap+'"]')?.click();
 };
 const block=node('section','sweIndependentDiscovery','<div id="sweIndependentDiscoveryRows"></div>');
 view.append(block);group(block,'discover',19);
 E('myPlayerRefresh')?.addEventListener('click',()=>{loadCommunity(true);discoveryLoadedAt=0;loadPublicDiscovery()});
 if(E('myPlayerOpportunities'))new MutationObserver(filterDiscovery).observe(E('myPlayerOpportunities'),{childList:true});
 const agenda=node('section','mineBanner','<strong>SWÉ SIMPLE</strong><h1>Mes SWÉ</h1><p>Retrouve tes matchs, tes tournois et tes compositions.</p><div id="mineActions"><button type="button" data-inbox38="simple" aria-haspopup="dialog">Les invitations</button><button type="button" data-player-panel="discover">Explorer les matchs →</button></div>');
 view.append(agenda);group(agenda,'mine',3);
 const mine=node('section','swePlayerMine','<div class="swe-player-section-head"><h3>Mes SWÉ organisés</h3><button type="button" id="swePlayerMineRefresh">Actualiser</button></div><div id="swePlayerMineRows" aria-live="polite"></div>');
 mine.className='swe-player-created-block';view.append(mine);
 const create=node('button','swePlayerManage','＋ Créer un SWÉ rapide');create.type='button';create.onclick=creator;E('mineActions').prepend(create);
 const manage=node('button','mineTools','Gérer mes matchs →');manage.type='button';
 manage.onclick=()=>{creator();E('swe4351Mine')?.scrollIntoView({behavior:'smooth',block:'center'})};mine.append(manage);
 E('swePlayerMineRefresh').onclick=()=>loadCommunity(true);
 const commercial=node('section','swePlayerCommercial','<div><span class="swe-player-kicker">ESPACE ORGANISATEUR</span><h2>Organise tes tournois avec SWÉ</h2><p>Compare les formules payantes Standard et Pro pour gérer ton groupe, tes équipes et tes classements.</p></div><button type="button" id="swePlayerOffers">Découvrir les formules →</button>');
 const groupHero=node('section','groupHero','<strong>SWÉ ORGANISATEUR</strong><h2>Crée ton groupe SWÉ</h2><p>Réunis tes joueurs, organise tes tournois et suis les classements de ton groupe. Choisis un abonnement pour profiter des fonctionnalités de SWÉ.</p><button type="button" data-player-panel="organizer">Découvrir les abonnements →</button>');
 view.append(groupHero);group(groupHero,'group',4);
 view.append(commercial);E('swePlayerOffers').onclick=()=>choose('organizer',true);
 view.addEventListener('click',e=>{const b=e.target.closest('[data-player-panel]');if(!b||b===view||!view.contains(b))return;e.preventDefault();if(b.dataset.playerPanel==='discover')filter=b.dataset.format||'all';choose(b.dataset.playerPanel,true);if(!b.closest('#simpleFilters'))window.scrollTo({top:0});closeAccount()});
 header.addEventListener('keydown',e=>{if(e.key==='Escape'){closeAccount();E('swePlayerAccountToggle').focus()}});
 document.addEventListener('click',e=>{const account=E('swePlayerAccount');if(account&&!account.contains(e.target))closeAccount()});
 document.addEventListener('click',e=>{const summary=e.target.closest?.('.swe-profile-fold>summary');if(!summary)return;e.preventDefault();const details=summary.parentElement;details.open=!details.open;summary.setAttribute('aria-expanded',String(details.open))},true);
}
function closeAccount(){E('swePlayerAccountMenu')?.classList.add('hidden');E('swePlayerAccountToggle')?.setAttribute('aria-expanded','false')}
function offerMode(on){
 document.documentElement.classList.toggle('swe-organizer-setup-active',on);
 if(!on)return;
 const setup=E('workspaceSetup');if(!setup)return;
 let back=E('swePlayerOfferBack');if(!back){back=document.createElement('button');back.id='swePlayerOfferBack';back.type='button';back.textContent='← Retour à mon espace joueur';setup.prepend(back);back.onclick=closeOffers}
 window.scrollTo({top:0,behavior:'smooth'});
}
function openOffers(){const setup=E('workspaceSetup');if(!setup)return;window.SWEOrganizerCheckout?.showStart();recordPanel('setup');E('accountOnboarding')?.classList.add('hidden');setup.classList.remove('hidden');setup.style.display='block';const radio=setup.querySelector('input[name="organizerType"][value="group"]');if(radio)radio.checked=true;offerMode(true);setup.scrollIntoView({behavior:'instant',block:'start'})}
function closeOffers(){E('workspaceSetup')?.classList.add('hidden');E('workspaceSetup')?.style.removeProperty('display');offerMode(false);if(typeof setView==='function')setView('myplayer');choose('home')}
function updateAccount(){
 const s=state(),p=s?.playerDashboard?.profile||{},name=p.nickname||p.first_name||p.display_name||'Mon compte';
 E('swePlayerName').textContent=name;E('swePlayerAvatar').textContent=name.slice(0,1).toUpperCase();

}
function more(n,panel){
 if(!n||n.querySelector('[data-player-more]'))return;
 const title=n.querySelector('.sectiontitle');if(!title)return;
 const b=document.createElement('button');b.type='button';b.dataset.playerPanel=panel;b.dataset.playerMore='1';b.className='swe-player-more';b.textContent='Tout voir →';title.after(b);
}
function statsPage(view,stats){
 if(!stats)return;
 stats.classList.add('statsPanel');
 if(!E('statsBanner')){
  const hero=node('section','statsBanner','<strong>SWÉ</strong><h1>Mes statistiques</h1><p>Retrouve tes performances sur le terrain.</p><button type="button" id="swePlayerCardShortcut"><svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="1" y="4" width="22" height="16" rx="3"/><circle cx="8" cy="10" r="2"/><path d="M4 17q4-8 8 0M14 10h6m-6 4h4"/></svg>Ma carte de joueur</button>');
  group(hero,'stats distinctions season',5);view.append(hero);E('swePlayerCardShortcut').onclick=openPlayerCard;
 }
 const source=E('myPlayerStats');
 if(source.dataset.cardsReady)return;
 source.dataset.cardsReady='1';
 const grid=node('div','statsPanels','');
 source.after(grid);
 const sections=[
  ['Activité','<circle cx="12" cy="7" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2M3 6a4 4 0 0 0 0 7l-2 5M21 6a4 4 0 0 1 0 7l2 5"/>',['Groupes','Tournois joués','Matchs']],
  ['Résultats','<circle cx="12" cy="12" r="10"/><path d="m12 7 5 4-2 5H9l-2-5zM12 7V2m5 9 5-1m-7 6 3 4m-9-4-3 4m1-9-5-1"/>',['Victoires','Buts','Passes décisives']],
  ['Profil de jeu','<path d="M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v6m-5 0h10"/>',['Trophées','Note moyenne','Rôle préféré']]
 ];
 const fields=new Map();
 for(const [title,icon,labels] of sections){
  const panel=document.createElement('section');
  panel.innerHTML='<h3><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7">'+icon+'</svg>'+title+'</h3>';
  for(const label of labels){
   const row=document.createElement('div'),value=document.createElement('b');
   fields.set(label,value);row.append(label,value);panel.append(row);
  }
  grid.append(panel);
 }
 function refresh(){
  const values=new Map();
  for(const item of source.children){
   const key=item.querySelector('small')?.textContent.trim()||'';
   const label=/^(tournoi|sw[eé])/i.test(key)?'Tournois joués':/^Passes/i.test(key)?'Passes décisives':/^Note/i.test(key)?'Note moyenne':key;
   values.set(label,item.querySelector('b')?.textContent);
  }
  for(const [label,field] of fields){
   const value=values.get(label)||'—';
   if(field.textContent!==value)field.textContent=value;
  }
 }
 refresh();
 new MutationObserver(refresh).observe(source,{childList:true,subtree:true,characterData:true});
}
function decorate(view){
 group(E('swePlayerQuick'),'home',0);

 group(view.querySelector('.player-hub-hero'),'profile',1);
 group(E('myPlayerCreateCard'),'home profile',1);
 const stats=card('myPlayerStats');group(stats,'stats',10);statsPage(view,stats);
 const title=stats?.querySelector('.sectiontitle');if(title&&title.textContent!=='Mes performances')title.textContent='Mes performances';
 const regs=card('myPlayerMySwes');group(regs,'mine',20);regs?.classList.add('mineSchedule');
 const regTitle=regs?.querySelector('.sectiontitle');if(regTitle)regTitle.textContent='Mes inscriptions';
 // Move the user's created SWÉs inside the native registrations card: one unified destination.
 const created=E('swePlayerMine');if(regs&&created&&created.parentNode!==regs)regs.append(created);
 group(created,'mine',21);
 const publicCard=card('myPlayerOpportunities');group(publicCard,'discover',18);
 const publicTitle=publicCard?.querySelector('.sectiontitle');if(publicTitle)publicTitle.textContent='Inscriptions';
 group(card('myPlayerPublic'),'profile',30);
 group(shell(E('swe4338Health')),'profile',40);
 group(shell(view.querySelector('.swe-history-link-card')),'stats',40);
 group(card('myPlayerRequests'),'home mine',35);
 group(shell(E('sweMyReliability')),'stats profile',45);
 group(card('myPlayerGroups'),'profile group',50);
 group(card('myPlayerInvites'),'home mine',31);
 group(E('swePlayerCommercial'),'home mine',selected==='mine'?80:6);
 // Keep native invitation nodes and handlers; restore their original location outside player view.
 const inv=E('inviteBox');if(inv&&!new URLSearchParams(location.search).has('invite')){if(!inviteAnchor){inviteAnchor=document.createComment('player-invite-home');inv.before(inviteAnchor)}if(inv.parentNode!==view)view.append(inv);group(inv,'home mine',-10);let refresh=E('swePlayerInviteRefresh');if(!refresh){refresh=document.createElement('button');refresh.id='swePlayerInviteRefresh';refresh.type='button';refresh.textContent='Actualiser';refresh.onclick=async()=>{refresh.disabled=true;try{if(typeof loadInvites==='function')await loadInvites()}finally{refresh.disabled=false}};inv.querySelector('.sectiontitle')?.after(refresh)}}
 const originalCta=shell(E('playerOrganizerCta'));if(originalCta)group(originalCta,'profile',55);
 const summary=E('swePlayerCommunityRegistrations');
 if(regs&&!summary){const n=node('div','swePlayerCommunityRegistrations');regs.append(n)}
 // Pick the four overview metrics by their labels; keep all eight in Mes stats.
 E('myPlayerStats')?.querySelectorAll(':scope > div').forEach(n=>{const text=n.querySelector('small')?.textContent||'';n.dataset.playerMetric=/joués|victoires|buts|passes/i.test(text)?'overview':'detail'});
}
function organizerRoster(x){
 const invite=community?.can_invite_available===true&&selected==='mine'&&x.visibility==='public'&&x.status==='open'&&new Date(x.start_at)>new Date()&&Number(x.confirmed||0)<Number(x.max_players)?'<button type="button" class="slotCall" data-call-slot="'+esc(x.id)+'">Inviter les joueurs disponibles</button><small role="status"></small>':'';
 const rows=(x.roster||[]).map(p=>'<li>'+esc(p.name)+(p.status==='requested'?' · Demande en attente':'')+' · '+Number(p.late||0)+' désistement(s) tardif(s)</li>');
 for(const guest of x.guest_names||[])rows.push('<li>'+esc(guest)+' · Sans compte</li>');
 const manage=x.status==='open'?'<button type="button" class="coolerBtn" data-manage-cooler="'+esc(x.id)+'">Gérer la 3ᵉ mitan</button>':'';
 return sent63(x)+invite+manage+(rows.length?'<details class="hostRoster"><summary>Joueurs et fiabilité</summary><ul>'+rows.join('')+'</ul></details>':'');
}
document.addEventListener('refresh81',()=>loadCommunity(true));
function renderCommunity(){
 drawHome();group(E('personal61'),'home discover mine',selected==='home'?-1:4);draw61();
 const out=E('swePlayerMineRows');if(!out)return;
 if(!community){simpleTeamMarkup(E('swePlayerCommunityRegistrations'),'');simpleTeamMarkup(out,loadError?'<p class="muted" role="status">Tes SWÉs ne sont pas disponibles pour le moment. Tu peux réessayer.</p>':'<p class="muted" role="status">Chargement de tes SWÉs…</p>');return}
 const all=Array.isArray(community.created)?community.created:[];
 const ordered=[...all].sort((a,b)=>(a.status!=='open')-(b.status!=='open')||String(a.start_at).localeCompare(String(b.start_at)));
 const rows=selected==='home'?ordered.slice(0,2):ordered;
 E('mineTools').hidden=!rows.length;
 simpleTeamMarkup(out,rows.length?rows.map(x=>'<article class="swe-player-match"><div class="host63"><span class="format63">'+format63(x)+'</span><b>'+((x.key78||x.visibility==='public')&&x.status==='open'&&new Date(x.start_at)>new Date()?'<a href="'+esc(access78.url(x.id,x.key78))+'">'+esc(x.title||'SWÉ rapide')+' ↗</a>':esc(x.title||'SWÉ rapide'))+'</b><div class="muted">'+esc(formatDate(x.start_at))+' · '+esc(x.venue_name||'Lieu à confirmer')+'</div>'+events81.buttons(x)+(x.status==='expired'?'':access78.manage(x)+organizerRoster(x)+simpleTeamDetails(x,'created'))+'</div><span class="swe-player-pill">'+(x.status==='finished'?'Terminé '+esc(x.score81||''):esc(Number(x.confirmed||0))+' / '+esc(Number(x.max_players||10))+' joueurs')+'</span></article>').join(''):'<p class="muted">Tu n’as pas encore créé de SWÉ rapide. Lance ton premier match !</p>');
 const regs=E('swePlayerCommunityRegistrations');
 if(regs){
  const joins=(Array.isArray(community.participations)?community.participations:[]).filter(x=>!all.some(c=>c.id===x.id)&&!games61().some(g=>g.id===x.id)&&x.status!=='invited').sort((a,b)=>Date.parse(b.start_at)-Date.parse(a.start_at));
  const visible=selected==='home'?joins.slice(0,2):joins;
  simpleTeamMarkup(regs,visible.length?'<h3 class="swe-player-small-title">Historique de mes SWÉ</h3>'+visible.map(x=>{
    const finished=x.match_status==='finished',label=finished?'Terminé'+(x.score81?' · '+x.score81:''):({confirmed:'Inscrit',invited:'Invité',waiting:'Liste d’attente',requested:'En attente',declined:'Refusé',cancelled:'Annulé',withdrawn:'Désinscrit'})[x.status]||x.status||'À confirmer';
    const link=x.visibility==='public'||['confirmed','invited','waiting','requested'].includes(x.status);
    return '<article class="swe-player-match"><div class="simple-history-info"><b>'+(link?'<a href="/swe-public.html?swe='+encodeURIComponent(x.id)+'">'+esc(x.title||'SWÉ rapide')+'</a>':esc(x.title||'SWÉ rapide'))+'</b><div class="muted">'+esc(formatDate(x.start_at))+' · '+esc(x.venue_name||'Lieu à confirmer')+'</div></div><span class="swe-player-pill">'+esc(label)+'</span>'+simpleTeamDetails(x,'history')+'</article>';
  }).join(''):'');
 }
}
function formatDate(date){if(!date)return 'Date à préciser';const d=new Date(date);return Number.isFinite(d.getTime())?d.toLocaleString('fr-FR',{timeZone:'America/Martinique',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Date à préciser'}
async function loadCommunity(force=false){
 const s=state(),c=api();if(!s?.session?.user?.id||!c||busy||(!force&&Date.now()-loadedAt<45000))return;
 busy=true;loadError=false;const ticket=++generation,uid=s.session.user.id;let deadline;
 try{
  const result=await Promise.race([c.rpc('get_my_community_swes_v2'),new Promise((_,reject)=>{deadline=setTimeout(()=>reject(new Error('timeout')),10000)})]);
  if(ticket!==generation||state()?.session?.user?.id!==uid)return;
  if(result.error)throw result.error;community=result.data||{created:[],participations:[]};
 }catch(_){if(ticket===generation)loadError=true}
 finally{clearTimeout(deadline);if(ticket===generation){busy=false;loadedAt=Date.now();renderCommunity();mergeOwnDiscovery();filterDiscovery()}}
}
function syncMode(){
 const s=state(),active=!!s?.session&&!s.publicMode&&!!E('view-myplayer')?.classList.contains('active')&&!E('main')?.classList.contains('hidden');
 document.documentElement.classList.toggle('swe-player-home-active',active);
 document.documentElement.classList.toggle('swe-player-admin',active && !!(s.isSuperAdmin || s.workspace?.role==='admin' || s.memberships?.some(m=>m.role==='admin')));
 if(!active&&inviteAnchor?.parentNode&&E('inviteBox')?.parentNode===E('view-myplayer'))inviteAnchor.after(E('inviteBox'));
 return active;
}
let discoveryLoading=false,discoveryLoadedAt=0;
function simpleDiscoveryCard(x,owned=false){
 const el=document.createElement('article');el.className='swe-player-public-row';el.dataset.game='simple-'+x.id;el.dataset.kind=category(Number(x.max_players)/2);
 const remaining=Math.max(0,Number(x.remaining??(Number(x.max_players)-Number(x.confirmed||0))));
 const matchFormat=el.dataset.kind==='5'?'5V5':el.dataset.kind==='11'?'11V11':'Format personnalisé · '+Number(x.max_players)+' joueurs';
 el.innerHTML='<strong>'+esc(x.title||'SWÉ')+'</strong><p>'+esc(matchFormat)+' · '+esc(formatDate(x.start_at))+' · '+esc(x.venue_name||'Lieu à confirmer')+'</p><p>'+esc(remaining)+(remaining===1?' place disponible sur ':' places disponibles sur ')+esc(x.max_players)+'</p><div class="matchActions"><span class="swe-player-pill" data-own-discovery hidden>Ton SWÉ · Organisateur</span><a href="/swe-public.html?swe='+encodeURIComponent(x.id)+'">Voir le match →</a></div>';
 if(owned)el.querySelector('[data-own-discovery]').hidden=false;
 return el;
}
function mergeOwnDiscovery(){
 const out=E('sweIndependentDiscoveryRows');if(!out)return;
 const eligible=(community?.created||[]).filter(x=>x.visibility==='public'&&x.status==='open'&&Date.parse(x.start_at)>Date.now());
 const ids=new Set(eligible.map(x=>'simple-'+x.id));
 for(const row of out.children){if(row.dataset.game?.startsWith('simple-')){const badge=row.querySelector('[data-own-discovery]');if(badge)badge.hidden=!ids.has(row.dataset.game)}}
 for(const x of eligible){if(!Array.from(out.children).some(row=>row.dataset.game==='simple-'+x.id))out.append(simpleDiscoveryCard(x,true))}
}
async function loadPublicDiscovery(){
 const view=E('view-myplayer');if(selected!=='discover'||!view||discoveryLoading||Date.now()-discoveryLoadedAt<30000)return;
 discoveryLoading=true;
 const uid=userId;
 discoveryError=false;filterDiscovery();
 const out=E('sweIndependentDiscoveryRows');
 try{
  const [{data,error},{data:details},{data:statuses},quick] = await Promise.all([sb.rpc('list_swe_discovery_public',{p_limit:60}),sb.rpc('swe_discovery_details_v1'),sb.rpc('my_swe_discovery_status_v1'),sb.rpc('simple_open_games_v1')]);
  if(uid!==userId)return;
  discoveryError=!!quick.error;
  const extra=new Map((Array.isArray(details)?details:[]).map(x=>[String(x.tournament_id),x]));
  sizes=new Map([...extra].map(([id,x])=>[id,x.team_size]));
  const saved=new Map((Array.isArray(statuses)?statuses:[]).map(x=>[String(x.tournament_id),x.status]));
  const records=Array.isArray(data)?data:[];
  const rows=records.filter(t=>t.registration_open&&Number(t.remaining_places)>0);
  out.replaceChildren();
  for(const x of Array.isArray(quick.data)?quick.data:[])out.append(simpleDiscoveryCard(x));
  mergeOwnDiscovery();
  if(error){discoveryError=true;console.warn('Tournament discovery',error);return}
  for(const t of rows){
   const card=document.createElement('article');card.className='swe-player-public-row';
   const title=document.createElement('strong');title.textContent=(t.tournament_name||'SWÉ')+' · '+(t.workspace_name||'');
   const info=extra.get(String(t.tournament_id))||{};
   const details=document.createElement('p');details.textContent=[t.tournament_date,t.start_time?String(t.start_time).slice(0,5):'',t.venue||'Lieu à confirmer',String(t.remaining_places)+' place(s) restante(s)'].filter(Boolean).join(' · ');
   const facts=document.createElement('p');facts.className='swe-player-discovery-facts';
   card.dataset.game=String(t.tournament_id);card.dataset.kind=category(info.team_size);
   const format={classic:'Classique',conquest:'Conquête',fast_conquest:'Fast Conquête',king_of_pitch:'Roi du terrain',swe_crown:'Roi du terrain'}[info.format]||'Tournoi';
   const fee=Number(t.entry_fee_cents||0), onsite=Number(info.onsite_entry_fee_cents||0);
   facts.textContent=[format,info.team_size?info.team_size+' joueurs par équipe':'',fee?'Participation : '+(fee/100).toFixed(2)+' €':'',onsite?'Sur place : '+(onsite/100).toFixed(2)+' €':'',info.match_duration_minutes?'Matchs de '+info.match_duration_minutes+' min':'',info.registration_deadline?'Fin des inscriptions : '+new Date(info.registration_deadline).toLocaleString('fr-FR'):''].filter(Boolean).join(' · ');
   const briefing=document.createElement('p');briefing.className='swe-player-discovery-briefing';
   briefing.textContent=info.briefing||'Les modalités seront précisées par l’organisateur.';
   const place=document.createElement('p');place.textContent=info.venue_address?'Adresse : '+info.venue_address:'';
   const status=document.createElement('div');status.className='swe-player-discovery-status';status.setAttribute('role','status');
   const dashboard=state()?.playerDashboard;
   const existing=(dashboard?.requests||[]).find(x=>String(x.tournament_id)===String(t.tournament_id));
   const savedStatus=saved.get(String(t.tournament_id));
   const direct=t.discovery_mode==='public';
   const mustPay=!!info.external_payment_required;
   const button=document.createElement('button');button.type='button';button.className='primary';
   button.textContent=direct?(mustPay?'💳 S’inscrire et payer':'⚡ Je participe'):'🙋 Demander à participer';
   button.dataset[direct?'playerDirectJoin':'playerRequestJoin']=t.tournament_id;
   if(savedStatus==='requested'||existing?.status==='pending'){status.textContent='⏳ Demande envoyée · En attente de validation par l’organisateur';button.disabled=true;button.textContent='Demande en attente';}
   else if(savedStatus==='confirmed'||existing?.status==='approved'||existing?.status==='accepted'){
    status.textContent='✅ Participation acceptée';
    if(direct&&!info.external_payment_required){button.textContent='Se désinscrire';button.className='swe-player-leave-button';delete button.dataset.playerDirectJoin;button.dataset.playerLeavePublicSwe=t.tournament_id;}
    else {button.disabled=true;button.textContent='Acceptée';}
   }
   else if(savedStatus==='waitlist'){status.textContent='🟠 Inscription enregistrée · En liste d’attente';if(direct&&!mustPay){button.textContent='Se désinscrire';button.className='swe-player-leave-button';delete button.dataset.playerDirectJoin;button.dataset.playerLeavePublicSwe=t.tournament_id;}else{button.disabled=true;button.textContent='En attente de place';}}
   else if(!direct){const note=document.createElement('p');note.className='swe-player-discovery-note';note.textContent='Ta demande sera transmise à l’organisateur. L’inscription n’est pas encore confirmée.';card.append(note);}
   card.append(title,details,facts,place,briefing,button,status);out.append(card);
  }
  discoveryLoadedAt=Date.now();
 }catch(e){discoveryError=true;console.warn('Public SWÉ discovery',e)}
 finally{
   if(uid!==userId)return;
   discoveryLoading=false;filterDiscovery();
   // A failed or unavailable discovery request must not flood the server on every rerender.
   discoveryLoadedAt=Date.now();
 }
}
function paint(){
 const active=syncMode(),s=state(),view=E('view-myplayer');if(!active||!view)return;
 const uid=s.session.user.id;if(uid!==userId){
  userId=uid;feedback61='';
  const route=history.state?.swePlayer;
  const restore=route?.user===uid&&panels.includes(route.panel);
  selected=restore?route.panel:new URLSearchParams(location.search).has('joinSwe')?'discover':'home';
  filter=restore&&selected==='discover'?route.format:'all';
  discoveryLoadedAt=0;discoveryLoading=false;sizes.clear();E('sweIndependentDiscoveryRows')?.replaceChildren();community=null;busy=false;loadedAt=0;generation++;tournamentData=null;tournamentBusy=false;tournamentLoaded=0;tournamentError=false;tournamentTicket++;seasonPick='';seasonMetric='mvp'}
 if(history.state?.swePlayer?.user!==uid)recordPanel(selected,true);
 else if(history.state.swePlayer.panel==='creator')recordPanel(selected);
 ensure(view);if(selected==='profile'&&E('playerPortrait58').dataset.uid!==uid){E('playerPortrait58').dataset.uid=uid;profilePlaces()}updateAccount();decorate(view);if(!E('workspaceSetup')?.classList.contains('hidden'))offerMode(true);view.dataset.playerPanel=selected;
 const hero=E('playerProfileBanner');if(hero){const pref=selected==='preferences';hero.querySelector('h2').textContent=pref?'Mes préférences':'Mon profil';const link=hero.querySelector('button');link.dataset.playerPanel=pref?'profile':'preferences';link.textContent=pref?'← Mon profil':'Mes préférences →'}
 view.querySelectorAll('[data-player-sections]').forEach(n=>n.classList.toggle('swe-player-filtered',!n.dataset.playerSections.split(' ').includes(selected)));
 view.querySelectorAll('#swePlayerNav button').forEach(b=>{const yes=b.dataset.playerPanel===selected||(b.dataset.playerPanel==='stats'&&['distinctions','season'].includes(selected));b.setAttribute('aria-current',yes?'page':'false')});
 view.querySelectorAll('#playerStatsTabs button').forEach(b=>b.setAttribute('aria-current',b.dataset.playerPanel===selected?'page':'false'));renderCommunity();loadCommunity();filterDiscovery();loadPublicDiscovery();renderTournamentData();loadTournamentData();
}
function schedule(){syncMode();clearTimeout(timer);timer=setTimeout(paint,260)}
['swe:rendered','swe:page-view','swe:player-ui-ready','swe:player-profile-updated'].forEach(e=>document.addEventListener(e,schedule));
document.addEventListener('swe:page-view',()=>{if(state()?.lastView==='simple-swe')loadedAt=0});
document.addEventListener('click',e=>{if(e.target.closest?.('.tabs button,[data-swe-go]'))schedule()});
window.addEventListener('pageshow',e=>{if(e.persisted)loadedAt=0;schedule()});
document.addEventListener('swe:discovery-updated',()=>{discoveryLoadedAt=0;loadPublicDiscovery()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&syncMode()){if(Date.now()-loadedAt>10000)loadCommunity(true);if(Date.now()-tournamentLoaded>10000)loadTournamentData(true)}});
// Poll only while the player area is visible to pick up newly validated teams without a reload.
setInterval(()=>{if(!document.hidden&&syncMode()){loadCommunity();loadTournamentData()}},45000);
document.addEventListener('swe:simple-match-created',()=>{loadedAt=0;discoveryLoadedAt=0;if(syncMode()){loadCommunity(true);loadPublicDiscovery()}});
document.addEventListener('click',e=>{if(e.target.closest?.('#cancelWorkspaceSetup')){offerMode(false);setTimeout(()=>{if(state()?.session&&typeof setView==='function')setView('myplayer')},0)}},true);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
setTimeout(paint,900);setTimeout(paint,2600);
window.SWEPlayerHome={openOffers,closeOffers,openPlayerCard,refreshInvites:()=>{if(typeof loadInvites==='function')loadInvites()}};
})();
