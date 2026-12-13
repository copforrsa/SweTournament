(()=>{'use strict';
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search),id=params.get('swe');
const client=window.supabase?.createClient('https://fbppesfxkvledwjemwsn.supabase.co','sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
const key='swe-guest-token:'+id;
let event=null,session=null;
function message(value,error=false){if(error&&$('title').textContent==='Chargement du match…')$('title').textContent='Invitation SWÉ';$('feedback').textContent=value;$('feedback').classList.toggle('error',error)}
function dateText(s){return new Date(s).toLocaleString('fr-FR',{timeZone:'America/Martinique',weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})}
function detail(label,value){const p=document.createElement('div');const b=document.createElement('strong');b.textContent=value;p.append(document.createTextNode(label),b);$('details').append(p)}
async function refresh(){
 if(!client||!id||!/^[0-9a-f-]{36}$/i.test(id)){message('Lien de match invalide.',true);return}
 let token=null;
 try{token=localStorage.getItem(key)}catch(_){}
 const {data,error}=await client.rpc('public_community_swe_details_v2',{p_swe_id:id,p_token:token});
 if(error)throw error;
 event=data;$('details').replaceChildren();
 $('info').hidden=!data?.available;
 $('organizer').textContent='';$('format').textContent='';$('when').textContent='';
 if(!data?.available){$('title').textContent='Match indisponible';message('Ce SWÉ est terminé, privé ou n’accepte plus d’inscriptions.',true);$('join').classList.add('hidden');return}
 $('title').textContent=data.title||'SWÉ public';
 $('when').textContent=dateText(data.start_at);
 $('format').textContent=' · '+(Number(data.max_players)===10?'5V5':Number(data.max_players)===22?'11V11':data.max_players+' joueurs');
 detail(data.venue_kind==='complex'?'Complexe':'Lieu',data.venue_name||'À préciser');
 if(data.terrain_label)detail('Terrain',data.terrain_label);
 if(data.venue_address)detail('Adresse',data.venue_address);
 const capacity=Number(data.max_players)||0,remaining=Math.max(0,Number(data.remaining)||0),occupied=Math.max(0,Math.min(capacity,capacity-remaining));
 $('availabilityText').textContent=remaining>0?'Places disponibles':'Match complet';
 $('availabilityCount').textContent=remaining+' / '+capacity+' restantes';
 $('availabilityProgress').max=Math.max(1,capacity);$('availabilityProgress').value=occupied;
 $('availability').classList.toggle('is-full',remaining===0);
 detail('Places restantes',String(data.remaining)+' / '+data.max_players);
 $('organizer').textContent='Organisé par '+(data.organizer_name||'Organisateur SWÉ');
 const footer=document.querySelector('footer');
 footer.hidden=false;footer.textContent='Paiement sur place';
 let online=false;
 if(data.payment_url){
  try{
   const url=new URL(data.payment_url);
   if(url.protocol==='https:'&&!url.username&&!url.password){
    const link=document.createElement('a');
    link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';
    link.textContent='Payer en ligne ↗';
    footer.replaceChildren(link,document.createTextNode('Lien de l’organisateur · '+url.hostname+' · Le paiement ne réserve pas ta place.'));
    online=true;
   }
  }catch(_){}
 }
 if(data.venue_kind==='complex')detail(online?'Tarif par joueur':'Tarif sur place',Number(data.onsite_entry_fee_cents)>0?(Number(data.onsite_entry_fee_cents)/100).toLocaleString('fr-FR')+' €':'À confirmer');
 const {data:{session:current}}=await client.auth.getSession();session=current;
 const confirmed=!!session&&data.my_status==='confirmed';
 const guest=!session&&data.my_guest;
 const pending=!!session&&data.my_status==='requested';
 const registered=confirmed||guest;
 $('players').replaceChildren();
 for(const name of data.players||[]){
  const li=document.createElement('li');li.textContent=name;$('players').append(li);
 }
 $('playerCount').textContent='Joueurs inscrits ('+data.confirmed+' / '+data.max_players+')';
 $('member').classList.toggle('hidden',!session||registered);
 $('visitor').classList.toggle('hidden',!!session||registered);
 $('guestForm').hidden=data.remaining<=0;
 $('loginBox').open=data.remaining<=0;
 $('withdraw').hidden=!registered;
 $('leaveForm').hidden=true;
 $('memberJoin').hidden=data.remaining<=0||pending;
 $('memberInfo').textContent=pending?'Ta demande est en attente.':data.remaining<=0?'Ce match est complet.':'Confirme ta présence avec ton profil SWÉ.';
 $('joinTitle').textContent=registered?'Ta place est réservée':data.remaining<=0?'Match complet':'Tu joues avec nous ?';
 $('lateHint').textContent=data.late_if_leave?'Attention, ce SWÉ est complet et commence dans deux heures ou moins. Ce retrait comptera comme un désistement de dernière minute.':'Un retrait compte comme tardif si le match est complet et commence dans deux heures ou moins.';
 $('join').classList.remove('hidden');
}
async function action(button,operation){
 if(!event?.available||button.disabled)return;
 button.disabled=true;
 try{
  const result=await operation();
  try{await refresh()}catch(_){$('join').classList.add('hidden');message(result+' Recharge la page pour actualiser la liste.');return}
  message(result);$('feedback').scrollIntoView({block:'nearest'});
 }catch(err){message(err.message||'Action impossible, réessaie.',true);$('feedback').scrollIntoView({block:'nearest'})}
 finally{button.disabled=false}
}
async function call(method,args){
 const {data,error}=await client.rpc(method,{p_swe_id:id,...args});
 if(error)throw error;
 return data;
}
$('guestForm').onsubmit=e=>{
 e.preventDefault();if(session)return;
 const name=$('guestName').value.trim();
 if(name.length<2)return message('Indique ton nom.',true);
 action(e.submitter,async()=>{
  const token=crypto.randomUUID();
  localStorage.setItem(key,token);
  await call('public_join_community_swe_guest_v2',{p_display_name:name,p_token:token});
  return 'Inscription confirmée. Pour te désinscrire, reviens sur ce navigateur.';
 });
};
$('memberJoin').onclick=e=>action(e.currentTarget,async()=>{
 const status=await call('public_join_community_swe_member_v1',{});
 return status==='already_pending'?'Demande en attente.':'Inscription confirmée !';
});
$('loginForm').onsubmit=e=>{
 e.preventDefault();
 action(e.submitter,async()=>{
  const {error}=await client.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});
  if(error)throw error;
  $('password').value='';
  return 'Connexion réussie.';
 });
};
$('leave').onclick=()=>{$('leaveForm').hidden=false;$('reason').focus()};
$('cancelLeave').onclick=()=>{$('leaveForm').hidden=true;$('reason').value=''};
$('leaveForm').onsubmit=e=>{
 e.preventDefault();
 const reason=$('reason').value.trim();
 if(!reason){$('reason').focus();return}
 action(e.submitter,async()=>{
  const data=session?await call('withdraw_from_community_swe',{p_reason:reason}):await call('leave_swe_guest_v1',{p_reason:reason,p_token:localStorage.getItem(key)});
  if(!session)localStorage.removeItem(key);
  $('reason').value='';
  return data.late?'Désinscription confirmée. Désistement de dernière minute enregistré.':'Désinscription confirmée.';
 });
};
refresh().catch(()=>message('Erreur de chargement. Réessaie.',true));
})();
