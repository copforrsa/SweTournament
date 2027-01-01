/* Verified-email player discovery and link request. No contact information is returned to the browser. */
(function(){
'use strict';
const mounted=new WeakMap();
function node(tag,text){const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;}
function mount(host,options){
 if(!host||!options?.client)return;
 const key=String(options.identityKey||'')+'|'+String(options.tournamentId||'');
 const old=mounted.get(host);
 if(old?.key===key)return;
 const state={key,serial:0};mounted.set(host,state);host.replaceChildren();
 const intro=node('p','Retrouve les profils associés à l’adresse email vérifiée de ton compte. Aucun code de tournoi nécessaire.');intro.className='muted';
 const search=node('button','🔎 Retrouver mon profil avec mon email');search.type='button';search.className='primary';
 const out=node('div');out.setAttribute('aria-live','polite');out.style.cssText='display:grid;gap:8px;margin-top:10px';
 host.append(intro,search,out);
 const still=()=>mounted.get(host)===state&&host.isConnected;
 async function find(){
  const serial=++state.serial;search.disabled=true;out.textContent='Recherche de tes profils…';
  try{
   const {data,error}=await options.client.rpc('my_registration_email_profiles_v1',{p_tournament_id:options.tournamentId||null});
   if(!still()||serial!==state.serial)return;
   if(error)throw error;
   out.replaceChildren();
   const list=Array.isArray(data)?data:[];
   if(!list.length){out.textContent='Aucun profil trouvé avec cette adresse. Vérifie que tu as renseigné le même email à l’inscription ou contacte ton organisateur.';return;}
   list.forEach(profile=>{
     const row=node('div');row.style.cssText='padding:12px;border:1px solid #d5e5dd;border-radius:12px;background:var(--card,#fff);color:inherit;display:grid;gap:6px';
     const name=node('strong',profile.player_name||'Joueur SWÉ'),info=node('small',profile.workspace_name+(profile.tournament_name?' · '+profile.tournament_name:''));info.className='muted';
     row.append(name,info);
     if(profile.status==='linked'){row.append(node('span','✅ Profil rattaché à ton compte'));if(options.onLinked){const see=node('button','Actualiser mes performances');see.type='button';see.onclick=()=>options.onLinked();row.append(see);}}
     else if(profile.status==='pending'){row.append(node('span','⏳ Demande envoyée – en attente de validation de l’organisateur.'));}
     else if(profile.status==='conflict'){row.append(node('span','Ce profil nécessite une vérification par l’organisateur.'));}
     else{
      const action=node('button','C’est moi – rattacher mon profil');action.type='button';action.className='primary';
      const msg=node('small');msg.setAttribute('role','status');
      action.onclick=async()=>{
       if(!window.confirm('Confirme que tu es bien « '+profile.player_name+' ». La demande sera vérifiée par ton organisateur.'))return;
       action.disabled=true;msg.textContent='Envoi de la demande…';
       try{
        const {data,error}=await options.client.rpc('request_my_registration_email_link_v1',{p_player_id:profile.player_id,p_tournament_id:options.tournamentId||null});
        if(!still())return;if(error)throw error;
        if(data?.status==='already_linked'){if(options.onLinked)options.onLinked();else await find();return;}
        await find();
       }catch(error){if(still()){msg.textContent=error?.message||'Demande impossible.';action.disabled=false;}}
      };
      row.append(action,msg);
     }
     out.append(row);
   });
  }catch(error){if(still()&&serial===state.serial)out.textContent=error?.message||'Recherche impossible. Réessaie.';}
  finally{if(still()&&serial===state.serial){search.disabled=false;search.textContent='Actualiser la recherche par email';}}
 }
 search.onclick=find;if(options.autoLoad)void find();
}
window.SWEEmailProfileLinks150={mount};
})();
