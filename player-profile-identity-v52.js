(()=>{'use strict';
const E=id=>document.getElementById(id);let waiting=false,stamp=0,owner='';
async function render(){
 let s;try{s=S}catch(_){return}
 const view=E('view-myplayer');if(!view?.classList.contains('active')||!s?.session||waiting||document.hidden||!navigator.onLine)return;
 const user=s.session.user.id;
 if(owner===user&&E('sweUnifiedForm')&&E('sweProfileIdentity52')?.parentNode===view&&E('swePlayerPreferencesTab52')&&E('sweProfileCatalog52')&&E('sweProfileNotifications52'))return;
 if(owner===user&&E('sweUnifiedForm')&&Date.now()-stamp<60000)return;
 owner=user;stamp=Date.now();
 waiting=true;
 try{
 const {data,error}=await sb.rpc('my_player_identity_form_v52');
 if(error||!data?.exists||s.session?.user?.id!==user)return;
 // Preserve live controls and unsaved changes when background refresh runs.
 if(E('swePlayerPreferencesTab52')?.dataset.uid===user&&E('sweUnifiedForm')&&E('sweProfileIdentity52')?.parentNode===view&&E('sweProfileCatalog52')&&E('sweProfileNotifications52')){stamp=Date.now();return;}
 E('swePlayerPreferencesTab52')?.remove();E('slotCard')?.remove();
 stamp=Date.now();
 let section=E('sweProfileIdentity52');if(!section){section=document.createElement('section');section.id='sweProfileIdentity52';section.className='card';view.append(section)}
 if(section.parentNode!==view)view.append(section);section.dataset.playerSections='profile';section.style.setProperty('--player-order','2');
 section.classList.toggle('swe-player-filtered',view.dataset.playerPanel!=='profile');
 section.replaceChildren();

 const hero=view.querySelector('.player-hub-hero');
 section.classList.add('card');
 section.dataset.playerSections='profile';section.style.setProperty('--player-order','0.5');
 section.innerHTML='<div class="swe-unified-header"><div class="swe-unified-identity"><div id="sweUnifiedAvatar" class="swe-unified-avatar" aria-label="Photo de profil"></div><div><h2>Mon profil joueur</h2><strong id="sweUnifiedName"></strong><p id="sweUnifiedId" class="muted"></p></div></div><button type="button" id="sweUnifiedEdit">Modifier mon profil</button></div><div id="sweUnifiedRead" class="swe-unified-read"></div><form id="sweUnifiedForm" hidden><div class="swe-unified-fields"><label>Prénom<input name="first" autocomplete="given-name" maxlength="80" required></label><label>Nom<input name="last" autocomplete="family-name" maxlength="80" required></label><label>Surnom<input name="nickname" maxlength="80" required></label><label>Date de naissance<input type="date" name="birth" min="1900-01-01" required></label><label>Ton niveau de foot selon toi<select name="skill" required><option value="">Choisis ta note</option><option value="1">1/10 · Je débute</option><option value="2">2/10</option><option value="3">3/10</option><option value="4">4/10</option><option value="5">5/10 · Intermédiaire</option><option value="6">6/10</option><option value="7">7/10</option><option value="8">8/10</option><option value="9">9/10</option><option value="10">10/10 · Excellent</option></select></label><label>Téléphone (facultatif)<input type="tel" name="phone" autocomplete="tel" maxlength="40" disabled></label><label class="swe-unified-wide">Photo de profil<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"><small>JPG, PNG ou WebP, 3 Mo maximum. La photo actuelle est conservée si tu ne choisis pas de fichier.</small></label></div><div class="swe-unified-actions"><button type="submit" class="primary">Enregistrer mes modifications</button><button type="button" id="sweUnifiedCancel">Annuler</button></div><p id="sweUnifiedStatus" role="status" aria-live="polite"></p></form>';
 const form=section.querySelector('#sweUnifiedForm'),read=section.querySelector('#sweUnifiedRead'),edit=section.querySelector('#sweUnifiedEdit'),editStatus=section.querySelector('#sweUnifiedStatus');
 let contact=null,saving=false;
 function syncAvatar(){
   const p=s.playerDashboard?.profile;
   if(p)Object.assign(p,{avatar_url:data.avatar_url,first_name:data.first_name,last_name:data.last_name,nickname:data.nickname,display_name:data.nickname||data.first_name});
   const avatar=section.querySelector('#sweUnifiedAvatar');
   if(avatar){
    if(data.avatar_url){let img=avatar.querySelector('img');if(!img){img=document.createElement('img');img.alt='Ma photo de profil';avatar.replaceChildren(img)}if(img.getAttribute('src')!==data.avatar_url)img.src=data.avatar_url}
    else avatar.textContent=(data.nickname||data.first_name||'S').slice(0,1).toUpperCase();
   }
   const name=section.querySelector('#sweUnifiedName');if(name)name.textContent=data.nickname||data.first_name||'';
   const id=section.querySelector('#sweUnifiedId');if(id)id.textContent=p?.public_player_id?'ID SWÉ : '+p.public_player_id:'';
   if(s.session?.user?.id===user){const nav=E('swePlayerAvatar');if(nav&&data.avatar_url){let img=nav.querySelector('img');if(!img){img=document.createElement('img');img.alt='';nav.replaceChildren(img)}if(img.getAttribute('src')!==data.avatar_url)img.src=data.avatar_url}}
 }
 function renderRead(){
  read.replaceChildren();
  const values=[['Prénom',data.first_name],['Nom',data.last_name],['Surnom',data.nickname],['Date de naissance',data.birth_date?.slice(0,10).split('-').reverse().join('/')],['Niveau déclaré',data.level10?data.level10+'/10':null]];
  for(const [label,val] of values){const row=document.createElement('div'),k=document.createElement('span'),v=document.createElement('strong');k.textContent=label;v.textContent=val||'Non renseigné';row.append(k,v);read.append(row)}
  syncAvatar();
 }
 function closeEdit(){form.hidden=true;read.hidden=false;edit.hidden=false;form.reset();editStatus.textContent=''}
 edit.onclick=async()=>{
  for(const [key,value] of [['first',data.first_name],['last',data.last_name],['nickname',data.nickname],['birth',data.birth_date?.slice(0,10)],['skill',data.level10]])form.elements[key].value=value??'';
  form.elements.birth.max=new Date().toISOString().slice(0,10);form.elements.photo.value='';form.elements.phone.disabled=true;
  read.hidden=true;edit.hidden=true;form.hidden=false;editStatus.textContent='';form.elements.first.focus();
  try{const r=await sb.rpc('get_my_player_identity_contact_v1');if(!r.error&&s.session?.user?.id===user&&r.data){contact=r.data;form.elements.phone.value=contact.phone_number||'';form.elements.phone.disabled=false}}catch(_){}
 };
 section.querySelector('#sweUnifiedCancel').onclick=()=>{if(!saving)closeEdit()};
 form.onsubmit=async ev=>{
  ev.preventDefault();if(saving||s.session?.user?.id!==user||!form.reportValidity())return;
  saving=true;const btn=form.querySelector('button[type="submit"]');btn.disabled=true;section.querySelector('#sweUnifiedCancel').disabled=true;editStatus.textContent='Enregistrement…';
  let avatar=data.avatar_url,identitySaved=false;
  try{
   const file=form.elements.photo.files[0];
   if(file){
    if(file.size>3*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Photo JPG, PNG ou WebP, 3 Mo maximum.');
    const path=user+'/profile-'+crypto.randomUUID()+'.'+(file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg');
    const up=await sb.storage.from('player-avatars').upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;
    avatar=sb.storage.from('player-avatars').getPublicUrl(path).data.publicUrl;
   }
   if(s.session?.user?.id!==user)throw Error('Session modifiée. Reconnecte-toi.');
   const fields={first_name:form.elements.first.value.trim(),last_name:form.elements.last.value.trim(),nickname:form.elements.nickname.value.trim(),birth_date:form.elements.birth.value,level10:Number(form.elements.skill.value),avatar_url:avatar};
   const result=await sb.rpc('save_identity80',{p_first:fields.first_name,p_last:fields.last_name,p_nickname:fields.nickname,p_birth:fields.birth_date,p_skill:fields.level10,p_avatar_url:fields.avatar_url||null});
   if(result.error)throw result.error;
   identitySaved=true;Object.assign(data,fields);renderRead();
   if(contact&&!form.elements.phone.disabled&&form.elements.phone.value.trim()!==(contact.phone_number||'')){
    const r=await sb.rpc('update_my_player_identity_contact_v2',{p_first_name:fields.first_name,p_last_name:fields.last_name,p_nickname:fields.nickname,p_phone_number:form.elements.phone.value.trim()||null,p_age:contact.age??null});
    if(r.error)throw r.error;contact=r.data||contact;
   }
   closeEdit();
   if(typeof loadMyPlayerDashboard==='function')await loadMyPlayerDashboard().catch(()=>null);
   syncAvatar();document.dispatchEvent(new CustomEvent('swe:player-profile-updated',{detail:{profile:s.playerDashboard?.profile}}));
   if(typeof toast==='function')toast('Profil mis à jour ✅');
  }catch(err){editStatus.textContent=(identitySaved?'Identité enregistrée. Téléphone non enregistré : ':'')+(err?.message||'Enregistrement impossible. Réessaie.')}
  finally{saving=false;btn.disabled=false;section.querySelector('#sweUnifiedCancel').disabled=false}
 };
 renderRead();
 const sport=document.createElement('form');
 sport.id='football80';sport.className='card';sport.dataset.playerSections='profile';sport.style.setProperty('--player-order','0.8');
 sport.classList.toggle('swe-player-filtered',view.dataset.playerPanel!=='profile');
 sport.innerHTML='<small>MON FOOTBALL</small><h3>Mes préférences de jeu</h3><div><label>Mon poste préférentiel<select name="position"><option value="">À préciser</option>'+['Gardien','Défenseur central','Latéral gauche','Latéral droit','Milieu défensif','Milieu relayeur','Milieu offensif','Ailier gauche','Ailier droit','Avant-centre','Polyvalent'].map(pos=>'<option>'+pos+'</option>').join('')+'</select></label><label>Mon joueur préféré<input name="favorite" maxlength="80" placeholder="Nom du joueur"></label><label>Mon équipe préférée<input name="team" maxlength="80" placeholder="Club ou sélection"></label></div><button type="submit">Enregistrer mes préférences de jeu</button><p role="status"></p>';
 const controls=sport.elements;
 controls.position.value=data.favorites?.position||'';
 controls.favorite.value=data.favorites?.player||'';
 controls.team.value=data.favorites?.team||'';
 sport.onsubmit=async ev=>{
  ev.preventDefault();if(s.session?.user?.id!==user)return;
  const btn=sport.querySelector('button'),msg=sport.querySelector('p');
  btn.disabled=true;msg.textContent='Enregistrement…';
  try{
   const r=await sb.rpc('save_football80',{p_level:null,p_position:controls.position.value,p_player:controls.favorite.value,p_team:controls.team.value});
   if(r.error)throw r.error;
   msg.textContent='Préférences enregistrées ✓';
  }catch(err){msg.textContent=err.message||'Enregistrement impossible.'}
  finally{btn.disabled=false}
 };
 E('football80')?.remove();view.append(sport);
 const prefs=document.createElement('div');prefs.className='swe-profile-preferences';
 prefs.innerHTML='<div class="swe-pref-heading"><span class="swe-pref-badge">⚙️</span><div><h2>Mes préférences</h2><p>Personnalise ton expérience SWÉ Tournament selon tes envies.</p></div></div><div class="swe-pref-panel"><h3>👤 Visibilité et communications</h3><p>Ton profil est privé par défaut. Choisis les informations que tu souhaites partager.</p><label class="swe-pref-setting"><input id="sweProfileCatalog52" type="checkbox"><span><strong>Rendre mon profil public et visible dans le catalogue</strong><small>Les autres joueurs pourront découvrir ton profil.</small></span></label><label class="swe-pref-setting"><input id="sweProfileNotifications52" type="checkbox"><span><strong>Recevoir les informations sur les SWÉs</strong><small>Actualités et communications de la communauté.</small></span></label></div><div class="swe-pref-panel"><h3>Notifications sur cet appareil</h3><p>Sois prévenu des matchs, équipes et tournois même lorsque ton téléphone est verrouillé.</p><div class="swe-pref-setting"><span class="swe-pref-push-status" id="sweProfilePushStatus52">Vérification des notifications…</span><button type="button" id="sweProfilePushEnable52" class="swe-pref-push-button">Activer les notifications</button></div></div><button type="button" class="primary" id="sweProfilePrefsSave52">Enregistrer mes préférences</button><span id="sweProfilePrefsFeedback52" role="status"></span>';
 section.append(prefs);
 const preferencesSection=document.createElement('section');preferencesSection.id='swePlayerPreferencesTab52';preferencesSection.dataset.uid=user;preferencesSection.className='card';preferencesSection.dataset.playerSections='preferences';preferencesSection.style.setProperty('--player-order','3');preferencesSection.classList.toggle('swe-player-filtered',view.dataset.playerPanel!=='preferences');preferencesSection.append(prefs);view.append(preferencesSection);
 const theme=document.createElement('fieldset');theme.className='swe-profile-theme-choices';theme.innerHTML='<legend>Préférence d’affichage</legend><label><input type="radio" name="sweProfileTheme52" value="light"><span>☀️ <strong>Mode clair</strong><small>Thème lumineux et moderne</small></span></label><label><input type="radio" name="sweProfileTheme52" value="dark"><span>🌙 <strong>Mode sombre</strong><small>Pour plus de confort visuel</small></span></label>';prefs.insertBefore(theme,E('sweProfilePrefsSave52'));
 theme.querySelector('input[value="'+(document.documentElement.dataset.sweTheme==='dark'?'dark':'light')+'"]').checked=true;
 theme.addEventListener('change',e=>{if(e.target.name!=='sweProfileTheme52')return;const mode=e.target.value;try{localStorage.setItem('swe-theme',mode)}catch(_){}if(document.documentElement.dataset.sweTheme!==mode){const toggle=document.getElementById('sweThemeToggle');if(toggle)toggle.click();else document.documentElement.dataset.sweTheme=mode;}});
 const panel=document.createElement('section');
 panel.className='swe-pref-panel slotsPanel';
 panel.innerHTML='<h3>Mes disponibilités</h3><p>Choisis tes créneaux chaque semaine, à l’heure de Martinique. Ils restent privés.</p><div id="weeklySlots"></div><button type="button" id="addSlot" disabled>+ Ajouter un créneau</button><p id="slotStatus" role="status">Chargement…</p><small>Les invitations dépendent de tes préférences. Tu restes libre de participer.</small>';
 panel.id='slotCard';panel.dataset.playerSections='profile preferences';panel.style.setProperty('--player-order','1');
 panel.classList.toggle('swe-player-filtered',!['profile','preferences'].includes(view.dataset.playerPanel));
 panel.insertAdjacentHTML('beforeend','<button type="button" id="saveWeekly" disabled>Enregistrer mes disponibilités</button>');
 view.insertBefore(panel,section.nextSibling);
 if(hero)hero.dataset.unifiedProfile='1';
 view.dataset.unifiedProfile='1';section.dataset.playerSections='profile';section.classList.add('card');
 E('saveWeekly').onclick=async()=>{if(!loaded)return;const b=E('saveWeekly');b.disabled=true;try{await saveSlots();status.textContent=E('sweProfileNotifications52').checked?'Disponibilités enregistrées.':'Disponibilités enregistrées. Active les alertes dans Mes préférences pour recevoir les invitations.'}catch(e){status.textContent=e.message}finally{b.disabled=false}};
 const slots=E('weeklySlots'),status=E('slotStatus'),add=E('addSlot');
 let loaded=false,dirty=false;
 function addRow(x){
  const row=document.createElement('div');row.className='slotRow';
  row.innerHTML='<select aria-label="Jour">'+['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'].map((day,i)=>'<option value="'+(i+1)+'">'+day+'</option>').join('')+'</select><input aria-label="Début" type="time" required><input aria-label="Fin" type="time" required><button type="button" aria-label="Retirer ce créneau">×</button>';
  const [day,start,end,remove]=row.children;
  day.value=x.d;start.value=x.s;end.value=x.e;
  remove.onclick=()=>{row.remove();dirty=true;add.disabled=false};
  slots.append(row);add.disabled=slots.children.length>=28;
 }
 slots.oninput=()=>dirty=true;
 async function loadSlots(){
  const {data,error}=await sb.rpc('swe_slots_v1');
  if(error||!Array.isArray(data)){status.textContent='Créneaux indisponibles.';add.disabled=false;add.textContent='Réessayer';add.onclick=()=>{add.disabled=true;loadSlots()};return}
  status.textContent='';loaded=true;E('saveWeekly').disabled=false;add.disabled=false;add.textContent='+ Ajouter un créneau';
  add.onclick=()=>{dirty=true;addRow({d:1,s:'18:00',e:'20:00'})};data.forEach(addRow);
 }
 const observe=new MutationObserver(()=>{if(!view.contains(panel))observe.disconnect();else if(['profile','preferences'].includes(view.dataset.playerPanel)){observe.disconnect();loadSlots()}});
 if(['profile','preferences'].includes(view.dataset.playerPanel))loadSlots();else observe.observe(view,{attributes:true,attributeFilter:['data-player-panel']});
 async function saveSlots(){
  if(!loaded||!dirty)return;
  const rows=Array.from(slots.children,row=>{const [d,s,e]=row.children;return {d:+d.value,s:s.value,e:e.value}});
  if(rows.some((x,i)=>!x.s||!x.e||x.e<=x.s||rows.slice(i+1).some(y=>x.d===y.d&&x.s<y.e&&y.s<x.e)))throw Error('Vérifie les heures et les chevauchements de créneaux.');
  const result=await sb.rpc('swe_slots_v1',{p_slots:rows});
  if(result.error)throw Error('Créneaux non enregistrés. Réessaie.');
  dirty=false;
 }
 const pushButton=E('sweProfilePushEnable52'),pushStatus=E('sweProfilePushStatus52');
 let pushActivating=false;
 async function refreshPushPreferences(){
  if(!pushButton||!pushStatus||pushActivating)return;
  pushButton.disabled=true;
  if(!('Notification'in window)||!('PushManager'in window)||!('serviceWorker'in navigator)){pushStatus.textContent='Notifications push indisponibles sur ce navigateur';pushButton.textContent='Indisponible';return}
  const registered=await navigator.serviceWorker.getRegistration().catch(()=>null);
  const subscription=await registered?.pushManager.getSubscription().catch(()=>null);
  if(s.session?.user?.id!==user||!pushButton.isConnected||pushActivating)return;
  let marked=false,owner='';try{marked=localStorage.getItem('swe_push_enabled_device_v1')==='1';owner=localStorage.getItem('swe_push_enabled_owner_v1')||''}catch(_){}
  const enabled=Notification.permission==='granted'&&!!subscription&&marked&&(!owner||owner===user);
  pushStatus.textContent=enabled?'✓ Appareil synchronisé':Notification.permission==='denied'?'Notifications bloquées dans les réglages du navigateur':'Notifications désactivées sur cet appareil';
  pushStatus.dataset.state=enabled?'enabled':Notification.permission==='denied'?'blocked':'inactive';
  pushButton.textContent=enabled?'✓ Notifications activées':Notification.permission==='denied'?'Notifications bloquées':'Activer les notifications';
  pushButton.disabled=enabled||Notification.permission==='denied';
 }
 pushButton.onclick=async()=>{if(pushButton.disabled||pushActivating)return;pushActivating=true;pushButton.disabled=true;pushButton.textContent='Activation…';pushStatus.textContent='Synchronisation…';pushStatus.dataset.state='inactive';try{
  if(typeof window.SWEEnablePushNotifications!=='function')throw Error('Module de notifications indisponible');
  await window.SWEEnablePushNotifications();
  pushActivating=false;await refreshPushPreferences();
 }catch(e){pushStatus.textContent=e?.message||'Activation impossible';pushStatus.dataset.state='error';pushButton.textContent='Réessayer';pushButton.disabled=Notification.permission==='denied'}finally{pushActivating=false}};
 refreshPushPreferences();
 // Recheck the local subscription when opening preferences or returning from browser settings.
 const pushRefresh=()=>{if(!pushButton.isConnected){document.removeEventListener('visibilitychange',pushRefresh);window.removeEventListener('focus',pushRefresh);document.removeEventListener('swe:page-view',pushRefresh);return}if(!document.hidden&&view.dataset.playerPanel==='preferences')refreshPushPreferences()};
 document.addEventListener('visibilitychange',pushRefresh);window.addEventListener('focus',pushRefresh);document.addEventListener('swe:page-view',pushRefresh);
 const profile=s.playerDashboard?.profile||{};E('sweProfileCatalog52').checked=!!profile.is_public&&!!profile.discoverable;E('sweProfileNotifications52').checked=!!profile.notify_upcoming_swes;
 E('sweProfilePrefsSave52').onclick=async()=>{const btn=E('sweProfilePrefsSave52');btn.disabled=true;const show=E('sweProfilePrefsFeedback52');try{await saveSlots()}catch(e){show.textContent=e.message;btn.disabled=false;return}const visible=E('sweProfileCatalog52').checked;const {error}=await sb.rpc('update_my_global_player_profile',{p_display_name:data.nickname||s.playerDashboard?.profile?.display_name||'',p_is_public:visible,p_discoverable:visible,p_notify_upcoming_swes:E('sweProfileNotifications52').checked,p_home_area:profile.home_area||null});show.textContent=error?'Erreur : '+error.message:(slots.children.length&&!E('sweProfileNotifications52').checked?'Créneaux enregistrés. Active les informations sur les SWÉs pour recevoir les invitations.':'✓ Préférences enregistrées');btn.disabled=false};
 }finally{waiting=false}
}
document.addEventListener('swe:rendered',render);document.addEventListener('swe:page-view',render);window.addEventListener('pageshow',()=>{stamp=0;render()});document.addEventListener('visibilitychange',render);
})();