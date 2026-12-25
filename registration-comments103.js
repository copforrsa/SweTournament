/* Per-tournament public comments. Profile and SWÉ comments are independent. */
(()=>{
'use strict';
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el};
const actionButton=(text,handler,cls)=>{const b=make('button',text,cls);b.type='button';b.onclick=handler;return b};
function mount(host,t){
 if(!host||!t?.id||host.querySelector(':scope > [data-roster-comments103]'))return;
 const section=make('section',null,'player swe-registration-settings103');section.dataset.rosterComments103=t.id;
 const title=make('h3','Commentaires sur la feuille d’inscription');section.append(title);
 const checkbox=(label,checked)=>{
   const wrap=make('label'),input=make('input');input.type='checkbox';input.checked=checked;wrap.append(input,make('span',label));section.append(wrap);return input;
 };
 const profile=checkbox('Afficher les commentaires enregistrés dans les profils',t.registration_profile_comments_enabled!==false);
 const event=checkbox('Afficher les commentaires du SWÉ (performances ou phrases spéciales)',t.registration_event_comments_enabled!==false);
 const feedback=make('small',null,'swe-comments-feedback103');feedback.setAttribute('role','status');
 const info=make('small','Les notes privées des joueurs restent confidentielles. Les notes en match et les badges d’assiduité ne sont pas affectés.');
 section.append(info,feedback);
 let busy=false;
 const rpc=(action,args={})=>sb.rpc('admin_swe_registration_comments103',{p_tournament:t.id,p_action:action,...args});
 const live=()=>section.isConnected;
 function applySettings(data){
   if(data?.profile_enabled!=null){t.registration_profile_comments_enabled=data.profile_enabled;profile.checked=data.profile_enabled;}
   if(data?.event_enabled!=null){t.registration_event_comments_enabled=data.event_enabled;event.checked=data.event_enabled;}
 }
 async function saveSettings(){
  if(busy)return;busy=true;profile.disabled=event.disabled=true;feedback.textContent='Enregistrement…';
  try{
   const {data,error}=await rpc('settings',{p_profile_enabled:profile.checked,p_event_enabled:event.checked});if(error)throw error;
   if(!live())return;applySettings(data);feedback.textContent='Préférences enregistrées.';
  }catch(e){if(live()){applySettings({profile_enabled:t.registration_profile_comments_enabled!==false,event_enabled:t.registration_event_comments_enabled!==false});feedback.textContent=e?.message||'Enregistrement impossible.'}}
  finally{busy=false;if(live())profile.disabled=event.disabled=false}
 }
 profile.onchange=event.onchange=saveSettings;
 const details=make('details',null,'swe-comments-edit103');details.append(make('summary','Gérer les phrases de ce SWÉ'));
 const body=make('div',null,'swe-comments-body103');
 const search=make('input');search.type='search';search.placeholder='Rechercher un joueur';search.setAttribute('aria-label','Rechercher un joueur');
 const select=make('select');select.setAttribute('aria-label','Choisir un joueur');
 const input=make('textarea');input.rows=3;input.maxLength=240;input.placeholder='Une phrase courte et positive pour ce SWÉ…';input.setAttribute('aria-label','Phrase publique de ce joueur');
 const count=make('small'),status=make('p',null,'swe-comments-feedback103');status.setAttribute('role','status');
 const context=make('p','La phrase ne concerne que ce tournoi. Elle ne modifie pas les commentaires du profil.','muted');
 const buttons=make('div',null,'row');let rows=[],loaded=false,editing=false;
 const updateControls=()=>{count.textContent=input.value.length+' / 240';const selected=rows.find(p=>p.id===select.value);input.disabled=!selected||editing;save.disabled=!selected||!input.value.trim()||editing;reset.disabled=!selected?.phrase||editing;search.disabled=select.disabled=editing||!loaded};
 const fill=(keep=select.value)=>{
   const q=search.value.trim().toLocaleLowerCase('fr'); const visible=rows.filter(p=>String(p.name).toLocaleLowerCase('fr').includes(q));
   select.replaceChildren(new Option('Choisir un joueur',''));
   for(const p of visible)select.add(new Option(p.name+(p.member===false?' · Invité':''),p.id));
   select.value=visible.some(p=>p.id===keep)?keep:'';paintPlayer();
 };
 function paintPlayer(){
   const p=rows.find(r=>r.id===select.value);
   input.value=p?.phrase||p?.fallback||'';status.textContent=p?.phrase?'Phrase personnalisée pour ce SWÉ.':p?.fallback?'Suggestion automatique de Noël.':'';
   updateControls();
 }
 const save=actionButton('Enregistrer la phrase',()=>submit('save'),'primary'),reset=actionButton('Rétablir la phrase automatique',()=>submit('reset'));
 async function submit(action){
   if(editing||!select.value||(action==='save'&&!input.value.trim()))return;
   const player=select.value;editing=true;updateControls();status.textContent='Enregistrement…';
   try{
    const {data,error}=await rpc(action,{p_player:player,p_phrase:action==='save'?input.value.trim():null});if(error)throw error;
    if(!live())return;rows=data.players||[];fill(player);status.textContent=action==='save'?'Phrase enregistrée pour ce tournoi.':'Phrase automatique rétablie.';
   }catch(e){if(live())status.textContent=e?.message||'Enregistrement impossible.'}
   finally{editing=false;if(live())updateControls()}
 }
 async function load(){
   if(loaded||editing)return;editing=true;status.textContent='Chargement des joueurs…';updateControls();
   try{
    const {data,error}=await rpc('list');if(error)throw error;
    if(!live())return;applySettings(data);rows=data.players||[];loaded=true;fill();
    status.textContent=rows.filter(p=>p.phrase).length+' phrase(s) personnalisée(s) pour ce SWÉ.';
   }catch(e){if(live())status.textContent=e?.message||'Chargement impossible. Ferme et rouvre ce panneau.'}
   finally{editing=false;if(live())updateControls()}
 }
 search.oninput=()=>fill();select.onchange=paintPlayer;input.oninput=updateControls;
 details.addEventListener('toggle',()=>{if(details.open)load()});
 buttons.append(save,reset);body.append(context,search,select,input,count,buttons,status);details.append(body);section.append(details);host.append(section);updateControls();
}
window.SWERegistrationComments103={mount};
})();
