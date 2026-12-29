(()=>{'use strict';
// Same player-home.js as production. Only the account and RPC results are simulated.
const E=id=>document.getElementById(id);
let started=false;
const install=({config:c,phase,role})=>{
 const finished=phase==='finished',past=finished||phase==='expired'||phase==='closed';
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
 const data={created:[],participations:[participated]};
 window.sb={rpc:async name=>({data:name==='get_my_community_swes_v2'?data:[]})};
 window.access78={url:()=> '#',manage:()=>''};window.events81={buttons:()=>''};
 window.loadInvites=async()=>{};window.toast=()=>{};
 // Avoid external navigation and real account controls inside the isolated sandbox.
 document.addEventListener('click',e=>{if(e.target.closest('a,#swePlayerLogout,#swePlayerCreateQuick,#swePlayerManage,#mineTools,#simpleCard,#swePlayerCardShortcut')){e.preventDefault();e.stopImmediatePropagation()}},true);
 // Populate the same native dashboard containers the production renderer reorganizes.
 E('myPlayerStats').innerHTML=['Matchs','Victoires','Buts','Passes'].map((label,i)=>'<div><small>'+label+'</small><b>'+(finished&&i<2?1:0)+'</b></div>').join('');
 E('myPlayerMySwes').innerHTML='<p class="muted">Aucun tournoi de démonstration.</p>';
 const panel=finished||phase==='closed'||phase==='expired'?'mine':'home';
 try{history.replaceState({swePlayer:{user:'player-preview',panel,format:'all'}},'')}catch(_){}
 document.dispatchEvent(new Event('swe:player-ui-ready'));
};
window.addEventListener('message',e=>{if(started||e.source!==parent||e.data?.type!=='swe-preview-config')return;started=true;install(e.data)});
let last=0;function report(){const height=Math.ceil(Math.max(document.body.scrollHeight,document.body.getBoundingClientRect().height));if(height!==last){last=height;parent.postMessage({type:'swe-preview-height',height},'*')}}new ResizeObserver(report).observe(document.body);window.addEventListener('load',report);
})();