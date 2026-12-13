(()=>{'use strict';
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search),id=params.get('swe');
const client=window.supabase?.createClient('https://fbppesfxkvledwjemwsn.supabase.co','sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
const key='swe-guest-token:'+id;
let event=null,session=null;
function message(value,error=false){if(error&&$('title').textContent==='Chargement du match…')$('title').textContent='Invitation SWÉ';$('feedback').textContent=value;$('feedback').classList.toggle('error',error)}
function dateText(s){return new Date(s).toLocaleString('fr-FR',{timeZone:'America/Martinique',weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})}
function detail(label,value){const p=document.createElement('div');const b=document.createElement('strong');b.textContent=value;p.append(document.createTextNode(label),b);$('details').append(p)}
function invitationUrl(){const url=new URL('/swe-public.html',location.origin);url.searchParams.set('swe',id);return url.href}
function shareText(){return '⚽ Rejoins notre SWÉ : '+(event?.title||'SWÉ public')+' !'}
function setShare(data,registered){
 const section=$('shareInvitation');section.hidden=!data?.available;
 if(section.hidden)return;
 $('shareTitle').textContent=registered?'Invite tes amis à jouer':'Partager cette invitation';
 const url=invitationUrl(),text=shareText();
 $('shareWhatsApp').href='https://wa.me/?text='+encodeURIComponent(text+'\n'+url);
 $('shareTelegram').href='https://t.me/share/url?url='+encodeURIComponent(url)+'&text='+encodeURIComponent(text);
}
async function copyInvitation(signal=false){
 const url=invitationUrl();
 try{if(!navigator.clipboard?.writeText)throw Error('clipboard');await navigator.clipboard.writeText(url);
 $('shareFeedback').textContent=signal?'Lien copié. Ouvre Signal et colle-le dans la conversation de ton choix.':'Lien copié !';$('shareFallback').hidden=true;
 }catch(_){const input=$('shareFallback');input.hidden=false;input.value=url;input.select();$('shareFeedback').textContent=signal?'Copie ce lien puis colle-le dans Signal.':'Sélectionne et copie le lien.'}
}
$('shareCopy').onclick=()=>copyInvitation();
$('shareSignal').onclick=async()=>{if(navigator.share){try{await navigator.share({title:event?.title||'SWÉ',text:shareText(),url:invitationUrl()});return}catch(err){if(err?.name==='AbortError')return}}await copyInvitation(true)};
function mapDestination(data){
 const lat=data.venue_latitude,lon=data.venue_longitude;
 if(lat!=null&&lon!=null&&String(lat).trim()!==''&&String(lon).trim()!==''&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lon))&&Math.abs(Number(lat))<=90&&Math.abs(Number(lon))<=180)return {query:Number(lat)+','+Number(lon),gps:true};
 const query=[data.venue_name,data.venue_address].filter(Boolean).join(', ');
 return {query:query?query+', Martinique':'',gps:false};
}
function renderLocation(data){
 const destination=mapDestination(data),box=$('venueLocation');box.hidden=!destination.query;if(box.hidden)return;
 $('venueLocationLabel').textContent=[data.venue_name,data.terrain_label,data.venue_address].filter(Boolean).join(' · ');
 $('venueLocationHint').textContent=destination.gps?'Point GPS enregistré par SWÉ.':'Recherche par adresse : vérifie le point de rendez-vous.';
 $('venueMap').href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(destination.query);
 $('venueRoute').href='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(destination.query);
}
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
 renderLocation(data);
 const capacity=Number(data.max_players)||0,remaining=Math.max(0,Number(data.remaining)||0),occupied=Math.max(0,Math.min(capacity,capacity-remaining));
 $('availabilityText').textContent=remaining>0?'Places disponibles':'Match complet';
 $('availabilityCount').textContent=remaining+' / '+capacity+' restantes';
 $('availabilityProgress').max=Math.max(1,capacity);$('availabilityProgress').value=occupied;
 $('availability').classList.toggle('is-full',remaining===0);
 detail('Places restantes',String(data.remaining)+' / '+data.max_players);
 $('organizer').textContent='Organisé par '+(data.organizer_name||'Organisateur SWÉ');
 const footer=document.querySelector('footer');
 footer.hidden=false;footer.textContent=data.venue_kind==='complex'?'Match · Paiement sur place':'';
 let online=false;
 if(data.payment_url){
  try{
   const url=new URL(data.payment_url);
   if(url.protocol==='https:'&&!url.username&&!url.password){
    const link=document.createElement('a');
    link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';
    link.textContent='Payer le match ↗';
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
 footer.hidden=!online&&data.venue_kind!=='complex';
 $('manageCooler').hidden=!data.owner;
 $('manageCooler').onclick=()=>window.sweCooler(id,client);
 const cooler=data.cooler;
 $('coolerInvite').hidden=!cooler;
 if(cooler){
  const items=Object.entries(cooler.items||{}),mine=cooler.mine,transfer=cooler.transfer;
  const transferLocked=transfer?.status==='declared'||transfer?.status==='received';
  const price=cooler.cents>0?(cooler.cents/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'}):'';
  $('coolerAmount').textContent=items.length?'Qu’est-ce que tu apportes ?':price||'Participation libre';
  $('coolerHint').textContent=!registered?'Inscris-toi pour choisir ta participation.':transfer?.status==='received'?'✓ Virement reçu et validé par l’organisateur.':transfer?.status==='declared'?'Virement déclaré · En attente de validation par l’organisateur.':mine==='@pay'?'Virement choisi · Utilise le libellé indiqué, puis confirme ton envoi.':mine?'Tu apportes ∙ '+mine:cooler.joined?'Présence confirmée.':'Choisis ce que tu apportes pour la 3ᵉ mitan.';
  const group=$('pickList');group.replaceChildren();
  const a=$('coolerPay');a.hidden=true;a.removeAttribute('href');
  $('coolerPayment').textContent=!cooler.url&&price?'Sur place · '+price:'';
  const transferBox=$('coolerTransfer');transferBox.replaceChildren();transferBox.hidden=true;
  function choose(button,pick){
   button.onclick=()=>action(button,async()=>{
    const r=await client.rpc('swe_cooler_choose',{p_id:id,p_token:token,p_pick:pick});
    if(r.error){await refresh();throw r.error}
    return pick?'Choix enregistré.':'Participation retirée.';
   });
  }
  const categories=new Map();
  for(const [name,n] of items){
   const category=cooler.alcohol?.includes(name)?'Alcool · +18 ans':['Eau','Jus','Sodas'].includes(name)?'Softs':['Chips','Fruits','Citron'].includes(name)?'À grignoter':['Glaçons','Sacs poubelle'].includes(name)?'Matériel':'Autres articles';
   if(!categories.has(category)){
    const section=document.createElement('div'),heading=document.createElement('b');
    heading.textContent=category;section.append(heading);categories.set(category,section);
   }
   const left=n-(cooler.taken?.[name]||0),b=document.createElement('button');
   b.type='button';b.textContent=name+' · '+(mine===name?'✓ Mon choix':left?left+' restant'+(left>1?'s':''):'Complet');
   b.disabled=!registered||left<=0||mine===name||transferLocked;
   choose(b,name);categories.get(category).append(b);
  }
  for(const title of ['Softs','À grignoter','Matériel','Autres articles','Alcool · +18 ans'])if(categories.has(title))group.append(categories.get(title));
  if(registered&&cooler.url)try{
   const u=new URL(cooler.url);
   if(u.protocol==='https:'&&!u.username&&!u.password){
    if(mine==='@pay'||transferLocked){
     if(!transferLocked){a.href=u.href;a.hidden=false;a.textContent='Faire le virement · '+price+' ↗'}
     $('coolerPayment').textContent='Paiement externe · '+u.hostname+' · Vérification manuelle par l’organisateur.';
     if(transfer?.reference){
      transferBox.hidden=false;
      const title=document.createElement('b');title.textContent='Libellé à saisir dans ton virement';
      const code=document.createElement('code');code.textContent=transfer.reference;
      const copy=document.createElement('button');copy.type='button';copy.className='coolerCopyRef';copy.textContent='Copier le libellé';
      copy.onclick=async()=>{try{await navigator.clipboard.writeText(transfer.reference);copy.textContent='✓ Libellé copié'}catch(_){window.prompt('Copie ce libellé :',transfer.reference)}};
      transferBox.append(title,code,copy);
      if(!transferLocked){
       const note=document.createElement('p');note.textContent='Effectue le virement depuis ton application bancaire, puis reviens ici pour confirmer ton envoi. Ne paie pas une seconde fois.';
       const confirm=document.createElement('button');confirm.type='button';confirm.className='coolerDeclare';confirm.textContent='J’ai effectué le virement';
       confirm.onclick=()=>{if(!window.confirm('Confirmes-tu avoir réellement effectué ce virement ? L’organisateur devra vérifier sa réception.'))return;action(confirm,async()=>{const r=await client.rpc('swe_cooler_declare_transfer',{p_id:id,p_token:token});if(r.error)throw r.error;return 'Virement déclaré.'})};
       transferBox.append(note,confirm);
      }
     }
    }else{
     const b=document.createElement('button');b.type='button';b.textContent='Je choisis le virement · '+price;
     choose(b,'@pay');group.append(b);
    }
   }
  }catch(_){}
  const btn=$('coolerJoin');btn.hidden=!registered||transferLocked||(!cooler.joined&&!!(items.length||cooler.url));
  btn.textContent=cooler.joined?'Retirer ma participation':'Je participe à la 3ᵉ mitan';
  if(cooler.joined)choose(btn,null);
  else btn.onclick=()=>action(btn,async()=>{
   const r=await client.rpc('swe_cooler_join',{p_id:id,p_join:true,p_token:token});
   if(r.error)throw r.error;
   return 'Participation confirmée.';
  });
 }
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
 setShare(data,registered);
 $('leaveForm').hidden=true;
 $('memberJoin').hidden=data.remaining<=0||pending;
 $('memberInfo').textContent=pending?'Ta demande est en attente.':data.remaining<=0?'Ce match est complet.':'Confirme ta présence avec ton profil SWÉ.';
 $('joinTitle').textContent=registered?'Ta place est réservée':data.remaining<=0?'Match complet':'Tu joues avec nous ?';
 $('lateHint').textContent=data.late_if_leave?'Attention, ce SWÉ est complet et commence dans deux heures ou moins. Ce retrait comptera comme un désistement de dernière minute.':'Un retrait compte comme tardif si le match est complet et commence dans deux heures ou moins.';
 $('join').classList.remove('hidden');
}
async function action(button,operation){
 if(!event?.available||button.disabled)return;
 const fromCooler=!!button.closest('#coolerInvite');
 button.disabled=true;
 try{
  const result=await operation();
  try{await refresh()}catch(_){$('join').classList.add('hidden');message(result+' Recharge la page pour actualiser la liste.');return}
  if(fromCooler){$('coolerInvite').scrollIntoView({block:'nearest'});return}message(result);$('feedback').scrollIntoView({block:'nearest'});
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
document.addEventListener('swe:cooler-updated',()=>refresh().catch(()=>message('Actualise la page.',true)));
refresh().catch(()=>message('Erreur de chargement. Réessaie.',true));
})();
