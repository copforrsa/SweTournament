(()=>{'use strict';
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search),id=params.get('swe');
const client=window.supabase?.createClient('https://fbppesfxkvledwjemwsn.supabase.co','sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
const key='swe-guest-token:'+id;
const raw78=new URLSearchParams(location.hash.slice(1)).get('invite');
const key78=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(raw78)?raw78:null;
let event=null,session=null,teamRequest=0,teamPollBusy=false;
function renderPublishedTeams(data){
 const section=$('teamComposition'),lists=$('teamCompositionLists'),badge=$('teamCompositionBadge'),status=$('teamCompositionStatus');
 const teams=data?.published_teams;
 const published=!!(teams?.published_at&&Array.isArray(teams.a)&&Array.isArray(teams.b));
 const waiting=!!(data?.available&&(data.my_status==='confirmed'||data.my_guest||data.owner));
 const signature=JSON.stringify(published?[teams,!!data.finished]:waiting?'pending':null);
 if(section.dataset.composition===signature)return;
 section.dataset.composition=signature;section.hidden=!published&&!waiting;lists.replaceChildren();
 if(section.hidden)return;
 badge.textContent=published?'✓ Équipes validées':'En attente de validation';badge.classList.toggle('pending',!published);
 const own=({a:'Équipe A',b:'Équipe B',substitutes:'Remplaçant'})[teams?.my_team];
 status.textContent=published?(own?(teams.my_team==='substitutes'?'Tu es remplaçant.':'Ton équipe : '+own+'.'):(data.finished?'Composition du match terminé.':'Voici les équipes validées par l’organisateur.')):'Les équipes seront affichées ici après validation par l’organisateur.';
 if(!published)return;
 const groups=[['a','Équipe A',teams.a],['b','Équipe B',teams.b]];
 if(Array.isArray(teams.substitutes)&&teams.substitutes.length)groups.push(['substitutes','Remplaçants',teams.substitutes]);
 for(const [group,label,players] of groups){
  const card=document.createElement('div');card.className='simple-composition-team';if(group===teams.my_team)card.classList.add('is-my-team');
  const heading=document.createElement('h3');heading.textContent=label+' · '+players.length;if(group===teams.my_team){const tag=document.createElement('small');tag.className='team-own-tag';tag.textContent='Ton équipe';heading.append(tag)}
  const list=document.createElement('ol');
  for(const player of players){const li=document.createElement('li');li.textContent=typeof player==='string'?player:player.name;if(player?.me===true){li.classList.add('is-me');const tag=document.createElement('b');tag.textContent=' · Toi';li.append(tag)}list.append(li)}
  card.append(heading,list);lists.append(card);
 }
}
async function refreshPublishedTeams(){
 if(!client||!event||document.hidden||teamPollBusy)return;
 teamPollBusy=true;const sequence=teamRequest;
 try{let token=null;try{token=localStorage.getItem(key)}catch(_){}
 const {data,error}=await client.rpc('details78',{p_swe_id:id,key78,p_token:token});
 if(!error&&sequence===teamRequest)renderPublishedTeams(data);
 }catch(_){}finally{teamPollBusy=false}
}
setInterval(refreshPublishedTeams,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshPublishedTeams()});
function message(value,error=false){if(error&&$('title').textContent==='Chargement du match…')$('title').textContent='Invitation SWÉ';$('feedback').textContent=value;$('feedback').classList.toggle('error',error)}
function dateText(s){return new Date(s).toLocaleString('fr-FR',{timeZone:'America/Martinique',weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})}
function detail(label,value){const p=document.createElement('div');const b=document.createElement('strong');b.textContent=value;p.append(document.createTextNode(label),b);$('details').append(p)}
function invitationUrl(){const url=new URL('/swe-public.html',location.origin);url.searchParams.set('swe',id);if(event?.mode78==='link'&&key78)url.hash='invite='+key78;return url.href}
function shareText(){return '⚽ Rejoins notre SWÉ : '+(event?.title||'SWÉ public')+' !'}
function setShare(data,registered){
 const section=$('shareInvitation');section.hidden=!data?.available||(data.private_only&&data.mode78!=='link');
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
let timer76;
function tick76(){
 const left=Math.ceil((Date.parse(event.start_at)-Date.now())/1000);
 if(left<=0){
  clearInterval(timer76);$('join').classList.add('hidden');$('clock76').textContent='Inscriptions closes';
  refresh().catch(()=>message('Recharge la fiche pour voir le statut du match.'));return;
 }
 $('clock76').textContent=(event.my_status==='invited'?'Invitation valable encore ':'Clôture des inscriptions dans ')+[Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(n=>String(n).padStart(2,'0')).join(' : ');
}
async function refresh(){
 const sequence=++teamRequest;
 if(!client||!id||!/^[0-9a-f-]{36}$/i.test(id)){message('Lien de match invalide.',true);return}
 let token=null;
 try{token=localStorage.getItem(key)}catch(_){}
 const {data,error}=await client.rpc('details78',{p_swe_id:id,key78,p_token:token});
 if(error)throw error;
 if(sequence!==teamRequest)return;
 event=data;renderPublishedTeams(data);$('details').replaceChildren();
 $('info').hidden=!data?.available;
 $('organizer').textContent='';$('format').textContent='';$('when').textContent='';
 $('shareInvitation').hidden=true;$('access77').hidden=true;
 clearInterval(timer76);$('clock76').hidden=true;$('review76').hidden=true;
 if(!data?.available){
  $('join').classList.add('hidden');
  $('title').textContent=data?.title||'Invitation SWÉ';
  if(data?.closed){
   $('when').textContent=dateText(data.start_at);
   message(data.expired?'SWÉ expiré · Effectif incomplet':data.finished?'Match terminé · '+(data.score81||'Inscriptions closes'):'Inscriptions closes · L’heure du coup d’envoi est passée.');
   if(data.review){$('review76').href='/bilan.html?id='+encodeURIComponent(data.review);$('review76').hidden=false}
  }else if(data?.private_only){
   $('title').textContent='SWÉ privé';
   message('Ce match est sur invitation. Le lien seul ne permet pas de s’inscrire. Connecte-toi avec le compte invité ou demande à l’organisateur de t’inviter avec ton ID SWÉ.');
   $('access77').hidden=false;
  }else message('Ce lien est invalide ou le match n’est plus disponible.',true);
  return;
 }
 $('clock76').hidden=false;timer76=setInterval(tick76,1000);tick76();
 $('title').textContent=data.title||'SWÉ public';
 $('when').textContent=dateText(data.start_at);
 $('format').textContent=(' · '+({link:'Privé par lien',private:'Sur invitation',manual:'Sur demande',auto:'Accès libre'}[data.mode78]||'SWÉ'))+' · '+(Number(data.max_players)===10?'5V5':Number(data.max_players)===22?'11V11':data.max_players+' joueurs');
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
 const waiting=data.my_status==='waiting',manual=data.mode78==='manual'&&data.my_status!=='invited',full=data.remaining<=0;
 const registered=confirmed||guest;
 if(full||data.waiting78)detail('Liste d’attente',String(data.waiting78||0)+' joueur(s)');
 $('loginBox').querySelector('summary').textContent=manual?'Me connecter pour demander une place':full?'Me connecter pour rejoindre la liste d’attente':'Me connecter à SWÉ';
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
  function itemIcon(name,adult){
   const key=name.toLowerCase();
   const drawings=[
    [/eau/,'<path fill="#59cfff" d="M20 3C17 10 8 18 8 25a12 12 0 0 0 24 0C32 18 23 10 20 3Z"/><path stroke="white" stroke-width="3" d="M14 24q-1 5 4 7"/>'],
    [/jus/,'<path d="M17 25L24 5h9"/><path fill="#ffb62e" d="M8 14h23l-4 22H12z"/><circle fill="#ff7a23" cx="11" cy="14" r="8"/><path stroke="#fff4b7" d="M6 14h10m-5-5v10M19 21h7"/>'],
    [/soda/,'<rect x="10" y="6" width="20" height="30" rx="5" fill="#ff6262"/><path fill="#fff" d="M10 19q10 3 20-6v8q-8 7-20 5z"/><path d="M11 5h18M11 36h18"/>'],
    [/chips/,'<path fill="#ffbc28" d="M5 5h30l-3 15 3 15H5l3-15z"/><path d="M6 10h28M6 30h28"/><ellipse fill="#ffef93" cx="20" cy="20" rx="8" ry="6" transform="rotate(-25 20 20)"/>'],
    [/citron/,'<ellipse fill="#ffe341" cx="20" cy="23" rx="15" ry="11" transform="rotate(-33 20 23)"/><path fill="#59ce76" d="M24 10Q12 11 12 3q10-2 12 7z"/>'],
    [/fruit/,'<path fill="#ff6565" d="M20 13C4 3 0 27 15 36l5-2 5 2C40 27 36 3 20 13Z"/><path fill="#67d48a" d="M20 13Q18 2 31 3q-1 10-11 10z"/>'],
    [/poubelle/,'<path fill="#8a82ef" d="M13 4h14l-4 8Q46 35 28 36H12Q-6 35 17 12Z"/><path d="M14 12h12"/><path stroke="white" d="M12 25l4-6"/>'],
    [/glaçon|glacon/,'<path fill="#86dfff" d="M4 13l16-9 16 9v16l-16 8-16-8z"/><path d="M4 13l16 8 16-8M20 21v16"/><path stroke="white" d="M11 15l9-5"/>'],
    [/bière|biere/,'<path fill="none" stroke-width="4" d="M26 16h9v12h-9"/><path fill="#ffbe27" d="M6 11h21v24H6z"/><path fill="white" d="M6 15Q0 6 10 7q4-8 11-2 12-1 7 10z"/><path stroke="#fff6bb" d="M13 20v10m7-10v10"/>']
   ];
   const shape=drawings.find(([re])=>re.test(key))?.[1]||(adult?'<path fill="#ffba54" d="M16 4h8v10l5 8v14H11V22l5-8z"/><path fill="white" d="M11 23h18v8H11z"/>':'<path fill="#56d7a8" d="M5 14h30l-3 20H8z"/><path fill="none" d="M12 15q8-22 16 0M14 24h12m-6-6v12"/>');
   return '<svg aria-hidden="true" width="36" height="36" viewBox="0 0 40 40" fill="none" stroke="#103830" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">'+shape+'</svg>';
  }
  const categories=new Map();
  for(const [name,n] of items){
   const category=cooler.alcohol?.includes(name)?'Alcool · +18 ans':['Eau','Jus','Sodas'].includes(name)?'Softs':['Chips','Fruits','Citron'].includes(name)?'À grignoter':/^(glaçons|sacs? poubelles?)$/i.test(name)?'Matériel':'Autres articles';
   if(!categories.has(category)){
    const section=document.createElement('div'),heading=document.createElement('b');
    section.dataset.flavour=['Softs','À grignoter','Matériel','Autres articles','Alcool · +18 ans'].indexOf(category);heading.textContent=category;section.append(heading);categories.set(category,section);
   }
   const left=n-(cooler.taken?.[name]||0),b=document.createElement('button');
   b.type='button';b.dataset.pick=mine===name?'mine':left<=0?'full':'free';
   b.innerHTML=itemIcon(name,!!cooler.alcohol?.includes(name))+'<span></span><small></small>';
   b.querySelector('span').textContent=name;
   b.querySelector('small').textContent=mine===name?'✓ Mon choix':left>0?left+' restant'+(left>1?'s':''):'Complet';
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
 $('guestForm').hidden=full||manual;
 $('loginBox').open=full||manual;
 $('withdraw').hidden=!registered&&!waiting&&!pending;
 setShare(data,registered);
 $('leaveForm').hidden=true;
 $('decline76').hidden=data.my_status!=='invited';
 $('memberJoin').textContent=manual?'Demander une place':full?'Rejoindre la liste d’attente':data.my_status==='invited'?'Accepter l’invitation':'Je participe →';
 $('memberJoin').hidden=waiting||pending;
 $('memberInfo').textContent=waiting?'Position '+data.rank78+' · Tu seras prévenu si une place se libère.':pending?'Ta demande est en attente.':manual?'L’organisateur doit valider ta demande. Si le match est complet, tu rejoindras la liste d’attente après validation.':full?'La prochaine place sera attribuée par ordre d’inscription.':'Confirme ta présence avec ton profil SWÉ.';
 $('joinTitle').textContent=registered?'Ta place est réservée':waiting?'Liste d’attente':pending?'Demande envoyée':manual?'Sur demande':full?'Match complet · Liste d’attente':'Tu joues avec nous ?';
 $('lateHint').textContent=data.late_if_leave?'Attention, ce SWÉ est complet et commence dans deux heures ou moins. Ce retrait comptera comme un désistement de dernière minute.':'Un retrait compte comme tardif si le match est complet et commence dans deux heures ou moins.';
 if(waiting||pending)$('lateHint').textContent='Tu peux retirer ta demande sans pénalité.';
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
  await call('guest78',{key78,p_display_name:name,p_token:token});
  localStorage.setItem(key,token);
  return 'Inscription confirmée. Pour te désinscrire, reviens sur ce navigateur.';
 });
};
$('decline76').onclick=e=>action(e.currentTarget,async()=>{await call('respond_community_swe_invite',{p_accept:false});return 'Invitation refusée.'});
$('memberJoin').onclick=e=>action(e.currentTarget,async()=>{
 const status=event.my_status==='invited'?(await call('respond_community_swe_invite',{p_accept:true})).status:await call('member78',{key78});
 return status==='waiting'?'Tu es sur la liste d’attente.':['requested','already_pending'].includes(status)?'Demande envoyée à l’organisateur.':'Inscription confirmée !';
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
