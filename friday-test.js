async function fridayTest40(client,id){
 const workspace='3a7b90b2-46a1-4125-9e6b-f580455b5cdb';
 let people=[],personal=false;
 try{
  if((await client.auth.getSession()).data.session){
   const {data}=await client.rpc('swe_roster_preview_v1',{p_workspace:workspace});
   if(data?.entrants?.length===22){
    const members=(await client.rpc('get_admin_workspace_players',{p_workspace_id:workspace})).data||[];
    const info=(await client.rpc('swe_roster42',{p_tournament:null,p_token:workspace})).data;
    people=data.entrants.map(({id,n})=>{const p=members.find(x=>x.id===id);return {story:info?.rows?.[id],name:p?.name,avatar_url:p?.avatar_url,n}});
    personal=people.every(p=>p.name);
   }
  }
 }catch{}
 if(new URLSearchParams(location.search).get('president')==='1')personal=false;
 if(!personal)people=Array.from({length:22},(_,i)=>({name:'Joueur test '+(i+1),n:i<12?4:i<18?1:0,avatar_url:'./assets/avatars-v4405/'+SWE_SIGNATURE_BALLONS[i%3]}));
 const date=new Date();date.setUTCDate(date.getUTCDate()+7-date.getUTCDay());
 if(!personal)people.forEach((p,i)=>{
   const n=[12,0,3,2,7][i]??p.n;
   p.story={n,last:n?new Date(+date-(i===3?70:7*(1+i%4))*86400000).toISOString().slice(0,10):null,pioneer:i===0,games:i===0?54:n*4,back:i===4,sporadic:i===2};
 });
 const t={id,name:'SWÉ test · Feuille du vendredi',status:'draft',format:'classic',registration_open:true,tournament_date:date.toISOString().slice(0,10),start_time:'09:00',venue:'Arena',max_players:35,team_size:5,entry_fee_cents:800,online_payment_enabled:false,admin_payment_link_enabled:false};
 if(!personal&&new URLSearchParams(location.search).get('president')==='1'){
   Object.assign(people[0],{name:'Forssa · démo',demoPresident:true});
 }
 const players=[...people,...['Alex','Sam','Charlie','Max'].map(name=>({name:name+' · test',n:0}))].map((p,i)=>({...p,id:crypto.randomUUID(),active:true,is_group_member:true}));
 const entry=p=>({player_id:p.id,tournament_id:id,present:true,registration_status:'confirmed',registered_at:new Date().toISOString()});
 const snapshot={workspace:{id:crypto.randomUUID(),name:'SWÉ test',third_half_enabled:true},players,tournaments:[t],tournament_players:players.slice(0,22).map(entry),matches:[],teams:[],team_players:[],goals:[],seasons:[],features:{}};
 const note=document.createElement('div');note.className='fridayNotice';
 note.textContent='TEST · '+(personal?'Liste du groupe':'Profils fictifs')+' · Aucun paiement ni envoi. Actualise pour revenir aux 22 inscrits.';
 document.getElementById('publicView').before(note);
 const fail=()=>({error:{message:'Action indisponible en démonstration.'}});
 async function rpc(op,a={}){
  if(op==='get_public_registration_update_v1')return {data:{snapshot:structuredClone(snapshot)}};
  if(op==='public_tournament_registration'){
   const p=players.find(p=>p.id===a.p_player_id);if(!p)return fail();
   snapshot.tournament_players=snapshot.tournament_players.filter(r=>r.player_id!==p.id);
   if(a.p_action==='join')snapshot.tournament_players.push(entry(p));
   return {data:{status:'confirmed'}};
  }
  if(op==='register_guest_with_level'||op==='register_existing_guest_with_level'){
   let guest=players.find(p=>p.id===a.p_existing);
   if(!guest){
    guest={id:crypto.randomUUID(),name:a.p_guest_name,active:true,is_group_member:false,n:0,guest_of_player_id:a.p_host_player_id};
    players.push(guest);
   }
   snapshot.tournament_players.push({...entry(guest),registered_by_player_id:a.p_host_player_id});
   return {data:{status:'confirmed'}};
  }
  if(op==='public_register_new_tournament_player'){
   const p={id:crypto.randomUUID(),name:a.p_name,active:true,is_group_member:true,n:0};
   players.push(p);snapshot.tournament_players.push(entry(p));return {data:{status:'confirmed'}};
  }
  if(op.startsWith('get_')||op.startsWith('list_'))return {data:null};
  return fail();
 }
 return {rpc,auth:{getSession:async()=>({data:{session:null}})},functions:{invoke:async()=>fail()}};
}
