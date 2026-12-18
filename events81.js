window.events81=(()=>{
 const active=new Map();
 function buttons(x){
  active.set(x.id,x);
  return '<div class="ops81">'+(x.status==='expired'?'<strong>Expiré · Effectif incomplet</strong>':'')+
    '<button type="button" data-copy81="'+x.id+'">Dupliquer</button>'+
    (['expired','open'].includes(x.status)&&Number(x.confirmed)<Number(x.max_players)?'<button type="button" class="danger" data-remove81="'+x.id+'">Supprimer</button>':'')+'</div>';
 }
 function popup(title,body,action,submit){
  const d=document.createElement('dialog');
  d.className='modal81';
  d.innerHTML='<form><small>SWÉ · ORGANISATION</small><h2>'+title+'</h2>'+body+'<p role="alert"></p><div class="ops81"><button type="button">Annuler</button><button class="primary" type="submit">'+action+'</button></div></form>';
  d.querySelector('button').onclick=()=>d.close();
  d.onclose=()=>d.remove();
  d.querySelector('form').onsubmit=async e=>{
   e.preventDefault();
   const btn=d.querySelector('[type=submit]');
   if(btn.disabled)return;
   btn.disabled=true;
   try{await submit(new FormData(e.target),d);d.close()}
   catch(err){d.querySelector('[role=alert]').textContent=err.message;btn.disabled=false}
  };
  document.body.append(d);d.showModal();return d;
 }
 async function rpc(name,args){
  const {data,error}=await sb.rpc(name,args);
  if(error)throw error;
  return data;
 }
 function copy(x,league81=false){
  const wid=S.workspace?.id||null;
  const d=popup('Dupliquer le SWÉ','<p>Tu gardes le format, le lieu et la glacière. Les inscriptions, invitations, équipes et résultats repartent de zéro.</p><label>Nom du SWÉ<input required name="title" maxlength="120"></label><label>Nouveau départ · Martinique<input type="datetime-local" name="kick" required></label>'+(league81?'<p>Clôture des inscriptions une minute avant le départ.</p>':'')+'<fieldset><legend>Nouvelles invitations</legend><p>Chargement du groupe…</p></fieldset>','Créer sans inviter',async(f,dialog)=>{
   const members=f.getAll('member');
   if(members.length&&!confirm('Envoyer une invitation à '+members.length+' membre(s) pour « '+f.get('title')+' » ?'))throw Error('Envoi annulé');
   const res=await rpc('copy81',{sid:x.id,league81,wid,kick:f.get('kick')+':00-04:00',title81:f.get('title').trim(),members});
   dialog.close();
   toast('SWÉ créé · '+res.invite_count+' invitation(s) envoyée(s)');
   if(league81){S.activeTour=res.id;await loadAll();setView('league');leaguePage69('days')}
   else document.dispatchEvent(new Event('refresh81'));
  });
  const title=d.querySelector('[name=title]');
  title.value=x.name||x.title||'SWÉ';
  title.select();
  const field=d.querySelector('fieldset');
  if(!wid){field.textContent='Aucun groupe sélectionné.';return}
  rpc('group81',{wid}).then(rows=>{
   if(!rows.length){field.textContent='Aucun membre avec un compte lié.';return}
   field.innerHTML='<legend>Nouvelles invitations</legend><button type="button">Tout le groupe</button><div></div>';
   const list=field.querySelector('div');
   for(const p of rows){
    const l=document.createElement('label'),i=document.createElement('input');
    i.type='checkbox';i.name='member';i.value=p.id;l.append(i,p.name);list.append(l);
   }
   field.onchange=()=>{
    const n=list.querySelectorAll(':checked').length;
    field.querySelector('button').textContent=n===rows.length?'Tout désélectionner':'Tout le groupe';
    d.querySelector('[type=submit]').textContent=n?'Créer et inviter ('+n+')':'Créer sans inviter';
   };
   field.querySelector('button').onclick=()=>{
    const select=!!list.querySelector(':not(label):not(:checked)');
    list.querySelectorAll('input').forEach(i=>i.checked=select);field.onchange();
   };
  }).catch(e=>field.textContent=e.message);
 }
 document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-copy81],[data-remove81],[data-result81]');
  if(!b)return;
  const {copy81,remove81,result81}=b.dataset;
  if(copy81)return copy(active.get(copy81));
  if(result81)return popup('Score final','<div class="ops81"><label>Équipe A<input type="number" min="0" required name="a"></label><label>Équipe B<input type="number" min="0" required name="b"></label></div>','Terminer le match',async f=>{
   await rpc('result81',{sid:result81,a:Number(f.get('a')),b:Number(f.get('b'))});document.dispatchEvent(new Event('refresh81'));
  });
  if(confirm('Supprimer définitivement « '+active.get(remove81).title+' » et ses inscriptions ?')){
   try{await rpc('remove81',{sid:remove81});document.dispatchEvent(new Event('refresh81'))}catch(err){alert(err.message)}
  }
 });
 return {copy,buttons};
})();
