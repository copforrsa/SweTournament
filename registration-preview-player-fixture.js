(()=>{'use strict';
// Same player-home.js as production. Only the account and RPC results are simulated.
const E=id=>document.getElementById(id);
let started=false;
const install=({config:c,phase,role,eventType})=>{
 const tournament=eventType==='tournament',finished=phase==='finished'||(tournament&&phase==='expired'),past=finished||phase==='expired'||phase==='closed';
 const cap=c.capacity,full=['full','review','ready','closed','finished'].includes(phase);
 const count=full?cap:Math.min(c.count,cap),published=['ready','closed','finished'].includes(phase);
 const names=['Alex','Sam','Mika','Noah','Jordan','Léo','Max','Éli','Nino','Téo','Chris','Jules','Tom','Raphaël','Loïc','Kylian','Sacha','Nolan','Isaac','Yan','Hugo','Yanis','Enzo','Matéo','Evan','Robin','Jad','Lenny','Kévin','Liam'];
 const players=Array.from({length:cap},(_,i)=>({name:(names[i]||'Joueur '+(i+1))+' (test)',me:i===0&&role==='member'}));
 const n=cap-cap%2;
 const teams=published?{published_at:new Date().toISOString(),my_team:role==='member'?'a':null,a:players.slice(0,n).filter((_,i)=>i%2===0),b:players.slice(0,n).filter((_,i)=>i%2===1),substitutes:players.slice(n)}:null;
 const initialStart=new Date(c.date+'T'+(c.time||'09:00')+':00-04:00').getTime(),startAt=new Date(past?Date.now()-3600000:Math.max(Date.now()+3600000,initialStart||0)).toISOString();
 const id='00000000-0000-4000-8000-000000000001';
 const participated={id,title:c.title,start_at:startAt,visibility:c.access==='private'||c.access==='link'?'private':'public',status:'confirmed',match_status:finished?'finished':phase==='expired'?'closed':'open',score81:finished?'3 – 2':null,max_players:cap,venue_name:c.venue,terrain_label:'Boulogne',published_teams:teams};
 window.S={playerAccountAccess:true,session:{user:{id:'player-preview'}},workspace:null,memberships:[],playerDashboard:{profile:{nickname:'Alex (test)'},stats:{matches:finished?1:0,wins:finished?1:0,goals:0,assists:0},my_swes:[],requests:[]},lastView:'myplayer',tournaments:[]};
 
 const data={created:[],participations:tournament?[]:[participated]};
 function tournamentFixture(){
  const tid='tournoi-test',season='saison-test',show=['ready','live','finished','expired'].includes(phase);
  const event={id:tid,name:c.title,tournament_date:c.date,start_time:c.time,venue:c.venue,workspace_name:'Groupe SWÉ (test)',season_id:season,status:finished?'finished':phase==='live'?'live':'draft',format:c.format,rating_version:2,teams_published_at:show?new Date().toISOString():null,rotation_state:{}};
  const participants=Array.from({length:Math.max(2,Math.min(cap,35))},(_,i)=>({id:'j'+i,name:(names[i]||'Joueur '+(i+1))+' (test)'}));
  const size=Math.max(2,Number(c.teamSize)||5),nTeams=Math.max(2,Math.floor(participants.length/size));
  const colors=['#d23d40','#3070d0','#139762','#dfaa22','#e67728','#8647b5','#547785'];
  const tm=Array.from({length:nTeams},(_,i)=>({id:'e'+i,tournament_id:tid,name:'Équipe '+(['Rouge','Bleue','Verte','Jaune','Orange','Violette','Grise'][i]||i+1),color:colors[i%colors.length]}));
  const roster=participants.map((p,i)=>({team_id:tm[Math.floor(i/size)%nTeams].id,player_id:p.id}));
  const matches=[],assignments=[],goals=[];
  if(show&&['live','finished','expired'].includes(phase)){
   let count=0;for(let round=0;round<(finished?2:1);round++)for(let i=0;i+1<tm.length;i+=2){
    const home=tm[i],away=tm[i+1],m={id:'match'+(++count),tournament_id:tid,home_team_id:home.id,away_team_id:away.id,match_order:count,pitch:['Carrefour','Mercedes','Boulogne'][(i/2)%3],status:finished||i===0?'finished':'live',home_score:i===0?2:1,away_score:i===0?0:1,rating_version:2,home_goalkeeper_id:i===0?'j0':null};
    matches.push(m);for(const r of roster.filter(r=>[home.id,away.id].includes(r.team_id)))assignments.push({match_id:m.id,team_id:r.team_id,player_id:r.player_id});
    if(m.status==='finished')for(const [team,score] of [[home,m.home_score],[away,m.away_score]])for(let k=0;k<score;k++){
      const side=roster.filter(r=>r.team_id===team.id);goals.push({match_id:m.id,team_id:team.id,scorer_player_id:side[0]?.player_id,assister_player_id:side[1]?.player_id,is_own_goal:false});
    }
   }
  }
  const x={tournament:event,my_player_ids:['j0'],notes_enabled:true,awards_enabled:true,teams:show?tm:[],roster:show?roster:[],players:show?participants:[],matches,assignments,goals,top:[]};
  if(finished)x.top=(window.SWETournamentMVP?.calculate(x)||[]).filter(r=>r.eligible).slice(0,5).map(r=>({player_id:r.id,name:r.name,avg_rating:r.avg,matches:r.matches,goals:r.g,assists:r.a}));
  const historical={...x,tournament:{...event,id:'history-test',name:'SWÉ précédent (test)',tournament_date:'2026-12-20',status:'finished',teams_published_at:'2026-12-20T12:00:00Z'},teams:tm.map(t=>({...t,tournament_id:'history-test'})),players:participants,roster,matches:matches.map(m=>({...m,tournament_id:'history-test',status:'finished'}))};
  // Every phase demonstrates historical awards with a completed fixture, not invented production data.
  if(!historical.matches.length){
    const m={id:'old-match',tournament_id:'history-test',home_team_id:tm[0].id,away_team_id:tm[1].id,match_order:1,pitch:'Carrefour',status:'finished',home_score:2,away_score:0,rating_version:2,home_goalkeeper_id:'j0'};
    historical.matches=[m];historical.assignments=roster.filter(r=>[tm[0].id,tm[1].id].includes(r.team_id)).map(r=>({...r,match_id:m.id}));historical.goals=[0,1].map(()=>({match_id:m.id,team_id:tm[0].id,scorer_player_id:'j0',assister_player_id:'j1',is_own_goal:false}));
  }
  historical.top=(window.SWETournamentMVP?.calculate(historical)||[]).filter(r=>r.eligible).slice(0,5).map(r=>({player_id:r.id,name:r.name,avg_rating:r.avg,matches:r.matches,goals:r.g,assists:r.a}));
  const titles=[historical,...(finished?[x]:[])].map(y=>y.top[0]).filter(Boolean);
  return {tournaments:[x,historical],seasons:[{id:season,name:'Saison 2026–2027',workspace_name:'Groupe SWÉ (test)',is_active:true,my_player_ids:['j0'],mvp_enabled:true,rankings_enabled:true,mvp:{rated_tournaments:titles.length,players:[{player_id:'j0',name:participants[0].name,mvp_count:titles.filter(y=>y.player_id==='j0').length},{player_id:'j2',name:participants[2]?.name||'Mika (test)',mvp_count:1}]},players:participants.slice(0,Math.min(10,participants.length)).map((p,i)=>({id:p.id,name:p.name,g:Math.max(0,8-i),a:Math.max(0,4-Math.abs(i-2))}))}]};
 }
 const tournamentData=tournament?tournamentFixture():{tournaments:[],seasons:[]};
 window.sb={rpc:async name=>({data:name==='get_my_community_swes_v2'?data:name==='get_my_tournament_history_v143'?tournamentData:[]})};

 window.access78={url:()=> '#',manage:()=>''};window.events81={buttons:()=>''};
 window.loadInvites=async()=>{};window.toast=()=>{};
 // Avoid external navigation and real account controls inside the isolated sandbox.
 document.addEventListener('click',e=>{if(e.target.closest('a,#swePlayerLogout,#swePlayerCreateQuick,#swePlayerManage,#mineTools,#simpleCard,#swePlayerCardShortcut')){e.preventDefault();e.stopImmediatePropagation()}},true);
 // Populate the same native dashboard containers the production renderer reorganizes.
 const ownMatchNotes=tournamentData.tournaments.flatMap(x=>(window.SWETournamentMVP?.matchRatings(x)||[]).filter(r=>r.playerId==='j0').map(r=>({ ...r,match:x.matches.find(m=>m.id===r.matchId)})));
 const totals=tournament?[ownMatchNotes.length,ownMatchNotes.filter(r=>r.teamId===r.match.home_team_id?r.match.home_score>r.match.away_score:r.match.away_score>r.match.home_score).length,ownMatchNotes.reduce((n,r)=>n+r.g,0),ownMatchNotes.reduce((n,r)=>n+r.a,0)]:[finished?1:0,finished?1:0,0,0];
 window.S.playerDashboard.stats={matches:totals[0],wins:totals[1],goals:totals[2],assists:totals[3]};
 E('myPlayerStats').innerHTML=['Matchs','Victoires','Buts','Passes'].map((label,i)=>'<div><small>'+label+'</small><b>'+totals[i]+'</b></div>').join('');
 E('myPlayerMySwes').innerHTML=tournament?'<p class="muted">'+(finished?'Aucun tournoi à venir.':'Inscription confirmée · '+c.title.replace(/[<>&]/g,'') )+'</p>':'<p class="muted">Aucun tournoi de démonstration.</p>';
 const panel=tournament||finished||phase==='closed'||phase==='expired'?'mine':'home';
 try{history.replaceState({swePlayer:{user:'player-preview',panel,format:'all'}},'')}catch(_){}
 document.dispatchEvent(new Event('swe:player-ui-ready'));
};
window.addEventListener('message',e=>{if(started||e.source!==parent||e.data?.type!=='swe-preview-config')return;started=true;install(e.data)});
let last=0;function report(){const height=Math.ceil(Math.max(document.body.scrollHeight,document.body.getBoundingClientRect().height));if(height!==last){last=height;parent.postMessage({type:'swe-preview-height',height},'*')}}new ResizeObserver(report).observe(document.body);window.addEventListener('load',report);
})();